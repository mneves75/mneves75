---- MODULE WorkPage ----
EXTENDS Integers, FiniteSets

CONSTANT LeafCount
ASSUME LeafCount \in Nat /\ LeafCount >= 3

Leaves == 1..LeafCount
LastSpread == (LeafCount - 1) \div 2
Rows == 1..4
Archive == {1, 2}
Live == {1, 3}
Categories == {"A", "B", "C"}
Category(row) == IF row <= 2 THEN "A" ELSE "B"
Filters == Categories \cup {"all", "in-motion"}
FocusControls == {"outside", "previous", "next"}
ControlFocus(kind) == [kind |-> kind, page |-> 0]

VARIABLES ledger, book, motion
vars == <<ledger, book, motion>>

Init ==
    /\ ledger = [ready |-> FALSE, selected |-> "all", visible |-> Rows,
                 archiveHidden |-> FALSE, announced |-> -1]
    /\ book = [ready |-> FALSE, spread |-> 0, visible |-> Leaves, focus |-> ControlFocus("outside"),
               previousDisabled |-> TRUE, nextDisabled |-> FALSE, turn |-> FALSE]
    /\ \E reduced, savedPause \in BOOLEAN :
          motion = [ready |-> FALSE, reducedAtLoad |-> reduced, reducedNow |-> reduced,
                    on |-> FALSE, savedPause |-> savedPause]

MountLedger ==
    /\ ~ledger.ready
    /\ ledger' = [ledger EXCEPT !.ready = TRUE]
    /\ UNCHANGED <<book, motion>>

VisibleRows(filter) ==
    {row \in Rows :
        IF filter = "in-motion" THEN row \notin Live
        ELSE filter = "all" \/ Category(row) = filter}

BookAfterFilter(filter) == book
BookAccidentallyFiltered(filter) ==
    IF filter = "all" THEN book ELSE [book EXCEPT !.visible = {}]

SelectFilter(filter) ==
    LET visible == VisibleRows(filter)
    IN /\ ledger.ready
       /\ ledger' = [ledger EXCEPT !.selected = filter, !.visible = visible,
                     !.archiveHidden = (visible \cap Archive = {}),
                     !.announced = Cardinality(visible)]
       /\ book' = BookAfterFilter(filter)
       /\ UNCHANGED motion

RenderSpread(spread) ==
    [book EXCEPT !.spread = spread, !.visible = {page \in Leaves : (page - 1) \div 2 = spread},
                 !.previousDisabled = (spread = 0), !.nextDisabled = (spread = LastSpread)]

MountBook ==
    /\ ~book.ready
    /\ book' = [RenderSpread(0) EXCEPT !.ready = TRUE]
    /\ UNCHANGED <<ledger, motion>>

FocusLeaf(page) ==
    /\ book.ready
    /\ page \in book.visible
    /\ book' = [book EXCEPT !.focus = [kind |-> "leaf", page |-> page]]
    /\ UNCHANGED <<ledger, motion>>

FocusControl(kind) ==
    /\ book.ready
    /\ book' = [book EXCEPT !.focus = ControlFocus(kind)]
    /\ UNCHANGED <<ledger, motion>>

CanAnimate == motion.on /\ ~motion.reducedNow
TurnDisplayed == book.turn /\ CanAnimate

GoTo(requested) ==
    LET target == IF requested < 0 THEN 0
                  ELSE IF requested > LastSpread THEN LastSpread ELSE requested
    IN /\ book.ready
       /\ target /= book.spread
       /\ book' = [RenderSpread(target) EXCEPT !.turn = CanAnimate,
                    !.focus = IF book.focus.kind = "leaf"
                              THEN ControlFocus(IF target > book.spread THEN "next" ELSE "previous")
                              ELSE book.focus]
       /\ UNCHANGED <<ledger, motion>>

ClearTurn ==
    /\ book.turn
    /\ book' = [book EXCEPT !.turn = FALSE]
    /\ UNCHANGED <<ledger, motion>>

MountMotion ==
    /\ ~motion.ready
    /\ motion' = [motion EXCEPT !.ready = TRUE, !.reducedAtLoad = motion.reducedNow,
                  !.on = ~motion.reducedNow /\ ~motion.savedPause]
    /\ UNCHANGED <<ledger, book>>

ToggleMotion ==
    /\ motion.ready
    /\ ~motion.reducedAtLoad
    /\ ~motion.reducedNow
    /\ motion' = [motion EXCEPT !.on = ~@, !.savedPause = motion.on]
    /\ UNCHANGED <<ledger, book>>

ChangeSystemMotion ==
    /\ motion' = [motion EXCEPT !.reducedNow = ~@]
    /\ UNCHANGED <<ledger, book>>

Next ==
    \/ MountLedger
    \/ \E filter \in Filters : SelectFilter(filter)
    \/ MountBook
    \/ \E page \in Leaves : FocusLeaf(page)
    \/ \E kind \in FocusControls : FocusControl(kind)
    \/ \E requested \in {book.spread - 1, book.spread + 1, 0, LastSpread} : GoTo(requested)
    \/ ClearTurn
    \/ MountMotion
    \/ ToggleMotion
    \/ ChangeSystemMotion

Spec == Init /\ [][Next]_vars

BeforeEnhancement ==
    /\ ~ledger.ready => (ledger.visible = Rows /\ ledger.selected = "all")
    /\ ~book.ready => (book.visible = Leaves /\ ~book.turn)
    /\ ~motion.ready => ~motion.on

FilterMatchesRows ==
    /\ ledger.visible \subseteq Rows
    /\ CASE ledger.selected = "all" -> ledger.visible = Rows
          [] ledger.selected = "in-motion" -> ledger.visible = Rows \ Live
          [] OTHER -> \A row \in Rows : (row \in ledger.visible) <=> (Category(row) = ledger.selected)
    /\ ledger.archiveHidden <=> ((ledger.visible \cap Archive) = {})
    /\ ledger.announced /= -1 => ledger.announced = Cardinality(ledger.visible)

BookPagesMatchSpread ==
    /\ book.spread \in 0..LastSpread
    /\ book.ready =>
         /\ book.visible = ({book.spread * 2 + 1, book.spread * 2 + 2} \cap Leaves)
         /\ book.previousDisabled <=> (book.spread = 0)
         /\ book.nextDisabled <=> (book.spread = LastSpread)

BookFocusStaysVisible ==
    IF book.focus.kind = "leaf"
    THEN book.focus.page \in book.visible
    ELSE book.focus.kind \in FocusControls

ReducedAtMountDisablesMotion == motion.reducedAtLoad => ~motion.on
SavedPauseDisablesMotion == motion.savedPause => ~motion.on
TurnHiddenWithoutMotion == ~CanAnimate => ~TurnDisplayed

LedgerSelectionLeavesBookAlone ==
    [][(ledger.selected' /= ledger.selected) => UNCHANGED book]_vars

NoNewTurnWithoutMotion ==
    [][(book.spread' /= book.spread /\ ~CanAnimate) => ~book.turn']_vars

====
