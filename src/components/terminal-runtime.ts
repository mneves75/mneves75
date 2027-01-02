// Lazy-loaded runtime for the hidden MN://TERMINAL easter egg.
// Loaded on first activation ("mn", Konami, or ⌘K) so normal page visits pay zero JS bytes for it.
let mounted = false;
let openFn: (() => void) | null = null;

function mount() {
  const overlay = document.getElementById('mn-terminal') as HTMLDialogElement | null;
  const screen = document.getElementById('mn-screen');
  const input = document.getElementById('mn-input') as HTMLInputElement | null;
  const closeBtn = document.getElementById('mn-terminal-close') as HTMLButtonElement | null;
  if (!overlay || !screen || !input || !closeBtn) return;

  const pt = overlay.dataset.lang === 'pt';
  const links = {
    work: overlay.dataset.work!,
    home: overlay.dataset.home!,
    github: overlay.dataset.github!,
    linkedin: overlay.dataset.linkedin!,
  };

  const BOOT = [
    'mn@dev:~$ mn --status',
    '..............................',
    pt ? '> sinal: recebido    > sistema: pronto' : '> signal: received    > system: ready',
    pt ? '> você encontrou o terminal escondido. bem-vindo(a).' : '> you found the hidden terminal. welcome.',
    pt ? '> digite <b>help</b> para ver os comandos.' : '> type <b>help</b> to see available commands.',
  ];

  const HELP = pt ? [
    '<b>help</b>      — esta lista',
    '<b>sobre</b>     — quem é o Marcus',
    '<b>stack</b>     — com o que ele constrói',
    '<b>trabalho</b>  — abrir os projetos',
    '<b>github</b>    — abrir o GitHub',
    '<b>linkedin</b>  — abrir o LinkedIn',
    '<b>theme</b>     — alternar claro/escuro',
    '<b>matrix</b>    — ...você sabe o que faz',
    '<b>cafe</b>      — combustível',
    '<b>clear</b>     — limpar a tela',
    '<b>exit</b>      — fechar (ou esc)',
  ] : [
    '<b>help</b>      — this list',
    '<b>about</b>     — who Marcus is',
    '<b>stack</b>     — what he builds with',
    '<b>work</b>      — open the projects',
    '<b>github</b>    — open GitHub',
    '<b>linkedin</b>  — open LinkedIn',
    '<b>theme</b>     — toggle light/dark',
    '<b>matrix</b>    — ...you know what it does',
    '<b>coffee</b>    — fuel',
    '<b>clear</b>     — clear screen',
    '<b>exit</b>      — close (or esc)',
  ];

  const UNKNOWN = pt ? [
    'comando não reconhecido. tenta <b>help</b>.',
    '404: comando não encontrado (mas o terminal você já encontrou).',
  ] : [
    'command not recognized. try <b>help</b>.',
    '404: command not found (but you did find the terminal).',
  ];

  let unknownIdx = 0;
  let timers: number[] = [];

  const line = (html: string, cls = '') => {
    const div = document.createElement('div');
    if (cls) div.className = cls;
    div.innerHTML = html;
    screen.appendChild(div);
    screen.scrollTop = screen.scrollHeight;
  };

  const open = () => {
    if (document.querySelector('dialog[open]')) return;
    screen.innerHTML = '';
    overlay.showModal();
    document.documentElement.classList.add('mn-terminal-open');
    timers = BOOT.map((l, i) => window.setTimeout(() => line(l, i < 2 ? 'sys' : ''), 110 * i));
  };

  const close = () => overlay.close();

  overlay.addEventListener('close', () => {
    timers.forEach(clearTimeout);
    timers = [];
    document.documentElement.classList.remove('mn-terminal-open');
  });

  const matrixRain = () => {
    const glyphs = '01█▓▒░<>/*+#@$%&';
    let n = 0;
    const iv = window.setInterval(() => {
      let out = '';
      for (let i = 0; i < 46; i++) out += Math.random() > 0.5 ? glyphs[Math.floor(Math.random() * glyphs.length)] : ' ';
      line(out, 'sys');
      if (++n > 12) {
        clearInterval(iv);
        line(pt ? '> acorda. os projetos são a evidência.' : '> wake up. the projects are the evidence.', 'acc');
      }
    }, 90);
    timers.push(iv);
  };

  const navigate = (path: string) => {
    line(`> cd ${path}`, 'sys');
    timers.push(window.setTimeout(() => { window.location.href = path; }, 350));
  };

  const run = (raw: string) => {
    const cmd = raw.trim().toLowerCase();
    line('<span class="acc">MN://&gt;</span> ' + raw.replace(/&/g, '&amp;').replace(/</g, '&lt;'), 'ok');
    if (!cmd) return;
    switch (cmd) {
      case 'help':
      case 'ajuda':
        HELP.forEach((h) => line(h));
        break;
      case 'about':
      case 'sobre':
        line(pt
          ? 'Marcus Neves — três décadas entregando sistemas de produção. Agora construindo apps nativos, sistemas de dados públicos e ferramentas para agentes de programação.'
          : 'Marcus Neves — three decades shipping production systems. Now building native apps, public-data systems and tools for coding agents.');
        break;
      case 'stack':
        line('typescript · swift · rust · react native · astro · cloudflare · sqlite · llms');
        line(pt ? '(este site: astro estático, zero framework JS no cliente.)' : '(this site: static astro, zero client-side JS framework.)', 'sys');
        break;
      case 'work':
      case 'trabalho':
        navigate(links.work);
        break;
      case 'home':
      case 'inicio':
      case 'início':
        navigate(links.home);
        break;
      case 'github':
        line(`<a href="${links.github}" target="_blank" rel="noreferrer">github://mneves75</a>`);
        break;
      case 'linkedin':
        line(`<a href="${links.linkedin}" target="_blank" rel="noreferrer">linkedin://mvneves</a>`);
        break;
      case 'theme':
      case 'tema': {
        document.dispatchEvent(new CustomEvent('mn:theme-toggle'));
        const next = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        line(pt ? `> tema: ${next === 'dark' ? 'grafite (dark)' : 'papel (light)'}` : `> theme: ${next === 'dark' ? 'graphite (dark)' : 'paper (light)'}`);
        break;
      }
      case 'matrix':
        matrixRain();
        break;
      case 'cafe':
      case 'café':
      case 'coffee':
        line('      ( (');
        line('       ) )');
        line('    ........');
        line('    |      |]');
        line('    \\      /');
        line("     `----'");
        line(pt ? '> café servido. sistema pronto.' : '> coffee served. system ready.');
        break;
      case 'clear':
      case 'cls':
        screen.innerHTML = '';
        break;
      case 'exit':
      case 'sair':
      case 'quit':
        close();
        break;
      case 'mn':
        line(pt ? '> isso. MN. o resto é evidência.' : '> yes. MN. the rest is evidence.');
        break;
      case 'sudo':
        line(pt ? 'permissão negada: ship beats perfect.' : 'permission denied: ship beats perfect.');
        break;
      default:
        line(UNKNOWN[unknownIdx++ % UNKNOWN.length]!);
    }
  };

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      run(input.value);
      input.value = '';
    }
  });
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) close();
  });

  openFn = open;
  mounted = true;
}

export function openTerminal() {
  if (!mounted) mount();
  openFn?.();
}
