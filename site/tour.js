// A short guided tour over the demo: each step opens a page and says what to try there.
(() => {
  if (window.self !== window.top && location.hash === '#preview') return; // the still preview on the portfolio page
  const STEPS = [
    {
      page: 'dashboard',
      title: 'Rika AI Dev Kit',
      html: `<p>Tools for working with AI coding agents: a short project overview for every agent, the checks and tests
        with only what failed, and several agents working side by side on one repository.</p>
        <p>This is the real web page (<code>rika ui</code>) on sample data: <i>Deep Thought</i>, a project
        that computes the Answer while four agent sessions look for the Question. Everything is clickable; nothing
        really runs. Don't panic.</p>`,
    },
    {
      page: 'dashboard',
      title: 'Servers and checks',
      html: `<p>The dev servers of the project, shared by every agent: one that runs is reused, never started twice
        (<code>rika server ensure web</code>).</p><p>It listens on <i>:4242</i>, of course, and this page itself on <i>:1337</i>.</p><p><b>Try:</b> Stop and Start <i>web</i>, then <b>Run all</b>
        on the checks and read the output console at the bottom.</p>`,
    },
    {
      page: 'dashboard',
      title: 'No request gets lost',
      html: `<p>Ask for something in the middle of other work and it lands in <b>Your requests</b>. Before the agent
        finishes, it is told what is still open (the <code>rika-todo</code> plugin).</p><p><b>Try:</b> press
        <b>Done</b> on one.</p>`,
    },
    {
      page: 'dashboard',
      title: 'Try it on your phone',
      html: `<p><code>rika-tunnel</code> gives the running project a public address, so it can be tried on a phone or
        shown to someone without publishing it anywhere. Here it is <i>tunnel-4242</i> under Servers, with a made-up
        address.</p>`,
    },
    {
      page: 'tasks',
      title: 'One board for people and agents',
      html: `<p>An agent takes work with <code>rika task take --as answer</code>: the free task of the highest
        priority, under a lock, so two agents never get the same one.</p><p><b>Try:</b> add a task, open a card and
        move it, or <b>Archive done</b>.</p>`,
    },
    {
      page: 'agents',
      title: 'Agents side by side',
      html: `<p>Four sessions: two in worktrees of their own (own branch, own ports +10, +20), two in the main
        folder. Each file an agent edits is claimed. When the second agent in <i>main</i> tries the README the first
        one edits, the edit is stopped and it reads:</p>
        <pre>README.md is being edited by another agent session (8badf00d, on main, last edit 0 min ago). Leave this
file to it: pick other work, or work in your own worktree.</pre>
        <p>The red alert: git already sees that <i>work/answer</i> and <i>work/question</i> both change
        <code>src/app.ts</code>. Below it, the notes agents left for the next session.</p>`,
    },
    {
      page: 'changes',
      title: 'Review and merge',
      html: `<p>The work of each worktree against <i>main</i>: commits, files, the diff, the task.</p>
        <p><b>Try:</b> open <b>Diff</b> on <i>work/answer</i>, then <b>Merge</b> it. The checks run first, then it
        is merged. Watch <i>work/question</i>: it now conflicts with <i>main</i>, and its Merge button locks until the
        conflict is resolved in its worktree.</p>`,
    },
    {
      page: 'tests',
      title: 'Only what failed',
      html: `<p><code>rika test</code> runs the tests and keeps only the failures, each with its place and reason:
        an agent reads ten lines instead of a thousand. It knows bun, Jest, Vitest, Go, cargo and pytest.</p>
        <p>Below, <b>All tests</b> lists every test by file or module.</p>
        <p><b>Try:</b> open the failure, then <b>Run tests</b> twice: six by nine is 54 the first time; the second
        run passes, as if the question agent switched to base 13.</p>`,
    },
    {
      page: 'project',
      title: 'What every agent reads first',
      html: `<p>At the start of each session an agent gets this overview: commands, docs, git state, the other
        agents and their files, conflicts, notes, open tasks. No exploring, no guessing.</p>`,
    },
    {
      page: 'dashboard',
      title: 'Get it',
      html: `<p>As Claude Code plugins, each one on or off alone:</p>
        <pre>/plugin marketplace add mazsola739/rika-ai-devkit
/plugin install rika-context@rika-ai-devkit
/plugin install rika-team@rika-ai-devkit</pre>
        <p>Or as a package, for git hooks, CI and other AI tools: <code>bun add -d rika-ai-devkit</code>. The
        commands also come as MCP tools (<code>rika mcp</code>).</p>
        <p><a href="https://mazsola739.github.io/rika-ai-devkit/" target="_blank" rel="noopener">Website</a> · <a href="https://github.com/mazsola739/rika-ai-devkit" target="_blank" rel="noopener">GitHub</a> · <a href="https://www.npmjs.com/package/rika-ai-devkit" target="_blank" rel="noopener">npm</a> · made by <a href="https://mazsola739.github.io/mazsola739/" target="_blank" rel="noopener">Rika</a> · <a href="https://mazsola739.github.io/mazsola739/support/" target="_blank" rel="noopener">♥ Sponsor</a> · MIT</p>`,
    },
  ];

  let step = 0;
  const box = document.createElement('aside');
  box.className = 'tour';
  box.setAttribute('aria-label', 'Demo tour');
  const reopen = document.createElement('button');
  reopen.className = 'tour-reopen';
  reopen.textContent = 'Tour';
  reopen.hidden = true;
  document.body.append(box, reopen);

  function show(i) {
    step = Math.max(0, Math.min(STEPS.length - 1, i));
    const s = STEPS[step];
    if (location.hash.slice(1) !== s.page) location.hash = s.page;
    box.innerHTML = `
      <div class="tour-head"><span class="tour-tag">Demo · sample data</span><span class="tour-count">${step + 1} / ${STEPS.length}</span>
        <button class="tour-x" aria-label="Close the tour">×</button></div>
      <h3>${s.title}</h3><div class="tour-body">${s.html}</div>
      <div class="tour-dots">${STEPS.map((_, j) => `<button aria-label="Step ${j + 1}" class="${j === step ? 'on' : ''}" data-i="${j}"></button>`).join('')}</div>
      <div class="tour-nav"><button class="tour-prev" ${step ? '' : 'disabled'}>Back</button>
        <button class="tour-next">${step === STEPS.length - 1 ? 'Explore on my own' : 'Next'}</button></div>`;
    box.querySelector('.tour-x').onclick = close;
    box.querySelector('.tour-prev').onclick = () => show(step - 1);
    box.querySelector('.tour-next').onclick = () => (step === STEPS.length - 1 ? close() : show(step + 1));
    for (const d of box.querySelectorAll('.tour-dots button')) d.onclick = () => show(Number(d.dataset.i));
  }
  function close() {
    box.hidden = true;
    reopen.hidden = false;
  }
  reopen.onclick = () => {
    box.hidden = false;
    reopen.hidden = true;
    show(step);
  };
  document.addEventListener('keydown', (e) => {
    if (box.hidden || e.target.closest('input, textarea, select')) return;
    if (e.key === 'ArrowRight') show(step + 1);
    if (e.key === 'ArrowLeft') show(step - 1);
  });
  show(0);
})();
