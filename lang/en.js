// English texts. Every file in lang/ has the same keys, `node --test` checks that.
const num = n => String(Math.round(n * 10) / 10);
const hours = n => `${num(n)} h`;
const tasks = n => `${n} ${n === 1 ? 'task' : 'tasks'}`;

export default {
  code: 'en',
  locale: 'en-GB',
  names: { owner: 'owner', captain: 'captain', crew: 'crew' },
  columns: { backlog: 'Backlog', todo: 'To do', doing: 'Doing', review: 'Review', demo: 'Demo', done: 'Done', dropped: 'Dropped' },
  kinds: { idea: 'idea', task: 'task', bug: 'bug' },
  marks: { milestone: 'milestone', release: 'release' },
  num,
  hours,
  similar: (low, high) => `similar took ${num(low)}-${hours(high)}`,
  spent: h => `took ${hours(h)}`,
  waitsFor: list => `waits for ${list}`,
  surprise: 'unplanned',

  // src/store.ts: refusals and history
  rules: {
    noTask: id => `There is no task #${id}`,
    noMilestone: id => `There is no milestone ${id}`,
    leadOnly: what => `Only the owner or the captain can ${what}`,
    accept: 'accept a task into Done',
    callDemo: 'call the owner to a demo',
    startSprint: 'start a sprint',
    finishSprint: 'finish a sprint',
    closeMilestone: 'close a milestone',
    deleteMilestone: 'delete a milestone',
    sprintName: n => `Sprint ${n}`,
    taskNeedsTitle: 'A task needs a title',
    created: 'new task',
    noField: name => `The field ${name} cannot be edited`,
    hoursRange: 'Hours are a number from 0 to 1000',
    kindIs: list => `A kind is one of: ${list}`,
    fields: {
      title: 'title', body: 'description', kind: 'kind', author: 'idea by', assignee: 'assignee', tags: 'tags',
      hours: 'estimate, h', spent: 'spent, h', milestone_id: 'milestone',
    },
    empty: 'empty',
    columnIs: list => `A column is one of: ${list}`,
    planOnly: 'The sprint has not started yet, so a task can only be put into it',
    takeFromTodo: (id, col) => `#${id} is in "${col}", tasks are taken only from "To do"`,
    takenBy: (id, who) => `#${id} already belongs to ${who}`,
    stillWaits: (id, list) => `#${id} waits for: ${list}`,
    emptyNote: 'A note cannot be empty',
    noQuestion: id => `#${id} has no open question`,
    selfWait: 'A task cannot wait for itself',
    loop: (blocker, blocked) => `That makes a loop: #${blocker} already waits for #${blocked}`,
    nowWaits: (id, title) => `waits for #${id} ${title}`,
    noLongerWaits: id => `no longer waits for #${id}`,
    sprintNeedsName: 'A sprint needs a name',
    sprintRunning: name => `"${name}" is already running`,
    sprintEmpty: 'The sprint is empty, put some tasks into it first',
    sprintStarted: name => `sprint "${name}" started`,
    restIs: 'Unfinished tasks go to backlog or next',
    sprintNotStarted: 'The sprint has not started yet',
    leftover: (name, next) => `not finished in "${name}", ${next ? 'moved to the next sprint' : 'returned to the backlog'}`,
    sprintFinished: (name, done, left) => `sprint "${name}" finished: ${done} done, ${left} left`,
    needsName: 'A name is required',
    markIs: 'The kind is milestone or release',
    markAdded: (kind, name) => `${kind} "${name}": added`,
    markDone: (kind, name) => `${kind} "${name}": done`,
    markReopened: (kind, name) => `${kind} "${name}": back in progress`,
    markDeleted: (kind, name) => `${kind} "${name}": deleted`,
  },

  projects: {
    noFolder: dir => `There is no folder ${dir}`,
    badKey: 'A project key is made of latin letters, digits and dashes, for example my-app',
    keyTaken: key => `The key ${key} is already taken`,
    unknown: key => `There is no project ${key}`,
    notHere: 'This folder belongs to no project, add --project',
    known: list => `Known projects: ${list || 'none yet, create one with init'}`,
  },

  cli: {
    help: ({ columns, kinds, owner, crew }) => `LightVPM: a task board for a human, a lead agent and its crew.

  serve [--open]                the board in a browser
  init --key my-app [--name ...] [--board file] [--sessions folder]
                                create a board for the current folder
  projects                      list known projects

  board                         the whole sprint
  next                          what can be taken right now
  list [--col backlog] [--find word]
  show 12                       a card with its history
  log                           what has been happening in the project

  take 12                       start working (refused if taken or waiting for another task)
  review 12 [--note "..."]      finished, please check
  demo 12 "what to look at"     show it to the ${owner}: hangs in "Waiting for you"
  done 12 [--note "..."]        accepted (owner and captain only)
  note 12 "..."                 a note in the history
  ask 12 "..."                  a question to the ${owner}, stays on the card
  answer 12 "..."               answer the question

  add "Title" [fields]          a new task: into the backlog, or into the sprint with --col todo
  edit 12 [fields]              change it
  move 12 todo                  ${columns}
  block 12 --by 7               12 cannot start until 7 is done
  unblock 12 --by 7

  sprint start | finish [--rest backlog|next] | edit [--name ...] [--goal ...]
  milestone add "Name" [--kind release] [--goal ...] | done 3 | delete 3
  milestones

Fields: --title --body --kind ${kinds} --tags "ui, sound" --hours 2 --spent 3
        --assignee --author --milestone 3
Common: --who ${crew}-1 (or LVPM_WHO), --project my-app (or LVPM_PROJECT), --json, --force for take`,
    question: text => `QUESTION: ${text}`,
    needId: 'A number is required, for example 12',
    planning: 'planning',
    running: 'running',
    empty: 'Empty',
    nothingFree: 'Nothing to take right now',
    nothingFound: 'Nothing found',
    ideaBy: who => `idea by ${who}`,
    milestone: name => `Milestone: ${name}`,
    holds: list => `Blocks: ${list}`,
    careful: list => `Careful, not done yet: ${list}`,
    finished: r => `${r.done} done, ${r.left} left, ${r.surprise} unplanned, took about ${hours(r.spent)}`,
    sprintUsage: 'sprint start, finish or edit',
    milestoneAdded: id => `Milestone ${id}`,
    milestoneUsage: 'milestone add, done or delete',
    ok: 'Done',
    closed: 'closed',
    progress: (done, total) => `${done} of ${total}`,
    noMilestones: 'No milestones',
    noCommand: cmd => `There is no command ${cmd}, see help`,
    created: (key, file) => `Board ${key} is ready: ${file}`,
    refused: text => `Refused: ${text}`,
  },

  server: {
    tooLong: 'Too much text',
    strangers: 'Not allowed from here',
    needJson: 'JSON required',
    noCommand: cmd => `There is no command ${cmd}`,
    badMethod: 'Method not allowed',
    notFound: 'Not found',
    alreadyOpen: address => `A board is already running: ${address}`,
    portTaken: port => `Port ${port} is taken by another program, set another one in settings.json or LVPM_PORT`,
    started: address => `LightVPM: ${address}\nThe board stops when this window is closed.`,
  },

  // web/index.html: {{key}}
  page: {
    project: 'Project',
    sprint: 'Sprint',
    gantt: 'Gantt',
    marks: 'Milestones and releases',
    archive: 'Archive',
    offline: 'The board does not respond. Start it again and this page will pick it up by itself.',
    backlog: 'Backlog',
    newIdea: 'New idea, press Enter',
    find: 'Find',
    findInBacklog: 'Find in the backlog',
    kind: 'Kind',
    all: 'all',
    ideas: 'ideas',
    tasks: 'tasks',
    bugs: 'bugs',
    planTitle: 'Planning a sprint',
    name: 'Name',
    goal: 'What for',
    goalHint: 'One phrase: what will be different when we finish',
    start: 'Start the sprint',
    planColumn: 'Going into the sprint',
    planEmpty: 'Drag cards here from the backlog',
    finish: 'Finish the sprint',
    todo: 'To do',
    doing: 'Doing',
    review: 'Review',
    demo: 'Demo',
    demoHint: 'Shown to the owner for a decision',
    done: 'Done',
    ganttHint: 'Hours from now, roughly. Drag the circle on the right onto another task to make it wait for this one. Drag the end of a bar to change the estimate, click an arrow to remove the link.',
    wholeBacklog: 'whole backlog',
    zoom: 'Zoom',
    small: 'small',
    medium: 'medium',
    large: 'large',
  },

  // web/app.js and web/gantt.js
  web: {
    look: 'have a look',
    waitsOwner: 'needs an answer',
    returned: n => `returned${n > 1 ? ` ×${n}` : ''}`,
    tasks,
    about: h => `about ${hours(h)}`,
    noEstimate: n => `${n} without an estimate`,
    seen: (n, total) => `${n} of ${total}`,
    nothingFound: 'Nothing found',
    noIdeas: 'No ideas yet',
    finishedOn: (name, day, results) => `${name} finished on ${day}: ${results}.`,
    noTasks: 'No tasks yet.',
    doneOf: (done, total) => `${done} of ${total} done`,
    results: r => [
      `${r.done} done`, r.left && `${r.left} not finished`, r.surprise && `${r.surprise} unplanned`, r.spent && `took about ${hours(r.spent)}`,
    ].filter(Boolean).join(', '),
    noMilestone: 'No milestone',
    allSorted: 'Everything is sorted out',
    reachedOn: (kind, day) => `${kind === 'release' ? 'released' : 'reached'} on ${day}`,
    left: h => `about ${hours(h)} left`,
    longest: (h, atLeast) => `longest chain ${atLeast ? 'at least ' : ''}${hours(h)}`,
    earlier: 'Earlier',
    later: 'Later',
    edit: 'Edit',
    reopen: 'Reopen',
    reach: kind => (kind === 'release' ? 'Release' : 'Reached'),
    dropHere: 'Drag tasks here',
    newMark: 'New milestone or release',
    name: 'Name',
    markGoal: 'What we will have when we get there',
    kind: 'Kind',
    add: 'Add',
    inbox: n => `Waiting for you: ${n}`,
    inboxTitle: 'Waiting for you',
    title: 'Title',
    close: 'Close',
    body: 'Description',
    waits: 'Waits for',
    holds: 'Blocks',
    pickTask: 'Number or title',
    whichWaits: 'Which task it waits for',
    whichHolds: 'Which task it blocks',
    noteHint: 'A note for the history',
    note: 'Note',
    write: 'Write',
    where: 'Column',
    assignee: 'Assignee',
    tags: 'Tags, comma separated',
    estimate: 'Estimate, hours',
    spent: 'Spent, hours',
    milestone: 'Milestone',
    author: 'Idea by',
    drop: 'Drop',
    none: 'none',
    unknown: 'unknown',
    lookAndSay: 'Have a look and tell',
    question: 'A question to the owner',
    answer: 'Answer',
    sendAnswer: 'Answer',
    accept: 'Accept',
    cutWith: id => `Remove the link with #${id}`,
    manyMatch: 'Several tasks match, pick one from the list',
    noSuchTask: 'There is no such task',
    dropped: id => `#${id} moved to "Dropped"`,
    undo: 'Undo',
    stillWaits: (id, list) => `#${id} still waits for ${list}`,
    unlinked: (blocked, blocker) => `#${blocked} no longer waits for #${blocker}`,
    relink: 'Restore the link',
    restore: 'Restore',
    loose: 'Done between sprints',
    archive: 'Archive',
    archiveEmpty: 'Nothing here yet.',
    finishTitle: name => `Finish "${name}"?`,
    finishRest: n => `What to do with the rest (${n})?`,
    toBacklog: 'Return to the backlog',
    toNext: 'Take into the next one',
    finish: 'Finish',
    keepGoing: 'Keep working',
    save: 'Save',
    cancel: 'Cancel',
    deleteMark: 'Delete, keep the tasks',
    closedWithRest: n => `Closed, although still open: ${tasks(n)}`,
    noProjects: 'No projects yet. In your project folder run: node <path to LightVPM>/lvpm.ts init --key my-app',

    ganttEmpty: 'Nothing here yet. Put tasks into the sprint or a milestone, or switch on "whole backlog".',
    whyNone: 'no estimate, drawn as one hour',
    whySimilar: 'based on similar tasks',
    whyHand: 'estimate',
    cut: (blocker, blocked) => `Remove the link #${blocker} → #${blocked}`,
    now: 'now',
  },
};
