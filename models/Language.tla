---- MODULE Language ----

Languages == {"en", "pt"}
Choices == Languages \cup {"unset"}
Methods == {"GET", "HEAD", "POST", "other"}

VARIABLES cookie, last
vars == <<cookie, last>>

Init ==
    /\ cookie \in Choices
    /\ last = [kind |-> "initial"]

RedirectsForArrival(method, internal, acceptsPt) ==
    /\ method \in {"GET", "HEAD"}
    /\ ~internal
    /\ IF cookie = "unset" THEN acceptsPt ELSE cookie = "pt"

RedirectsWithoutChoice(method, internal, acceptsPt) ==
    /\ method \in {"GET", "HEAD"}
    /\ ~internal
    /\ acceptsPt

VisitRoot(method, internal, acceptsPt) ==
    LET redirect == RedirectsForArrival(method, internal, acceptsPt)
    IN /\ UNCHANGED cookie
       /\ last' = [kind |-> "root", method |-> method, internal |-> internal,
                   acceptsPt |-> acceptsPt, route |-> IF redirect THEN "pt-br" ELSE "assets",
                   before |-> cookie, renewed |-> cookie]

SaveChoice(method, internal, requested) ==
    LET status == CASE method /= "POST" -> 405
                    [] ~internal -> 403
                    [] requested \notin Languages -> 400
                    [] OTHER -> 204
    IN /\ cookie' = IF status = 204 THEN requested ELSE cookie
       /\ last' = [kind |-> "save", method |-> method, internal |-> internal,
                   requested |-> requested, status |-> status, before |-> cookie]

Next ==
    \E method \in Methods, internal \in BOOLEAN :
        \/ \E acceptsPt \in BOOLEAN : VisitRoot(method, internal, acceptsPt)
        \/ \E requested \in Choices : SaveChoice(method, internal, requested)

Spec == Init /\ [][Next]_vars

CookieDomain == cookie \in Choices

RootPassesThrough ==
    IF last.kind = "root"
    THEN (last.internal \/ last.method \notin {"GET", "HEAD"}) => last.route = "assets"
    ELSE TRUE

ExplicitChoiceWins ==
    IF last.kind = "root"
    THEN (last.method \in {"GET", "HEAD"} /\ ~last.internal /\ cookie \in Languages)
         => ((last.route = "pt-br") <=> (cookie = "pt"))
    ELSE TRUE

NegotiateWithoutChoice ==
    IF last.kind = "root"
    THEN (last.method \in {"GET", "HEAD"} /\ ~last.internal /\ cookie = "unset")
         => ((last.route = "pt-br") <=> last.acceptsPt)
    ELSE TRUE

RootPreservesChoice ==
    IF last.kind = "root"
    THEN /\ cookie = last.before
         /\ last.renewed = last.before
    ELSE TRUE

OnlyValidSaveUpdatesChoice ==
    IF last.kind = "save"
    THEN /\ (last.status = 204) <=>
            (last.method = "POST" /\ last.internal /\ last.requested \in Languages)
         /\ IF last.status = 204
            THEN cookie = last.requested
            ELSE cookie = last.before
    ELSE TRUE

====
