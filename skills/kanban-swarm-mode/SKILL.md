---
name: kanban-swarm-mode
license: MIT
description: >-
  Runs a project with a team of agents: the main agent becomes the captain, keeps a kanban board with sprints, hands cards out to
  subagents in separate git worktrees, checks and merges their work itself, and shows the owner finished results. Use it whenever the
  user asks, in any language, for something like "put a team together", "hand this out to agents", "run this with a team of agents",
  "work as a swarm", "swarm mode", "kanban mode", "run this in sprints", "set up a board", "sort my ideas into cards", "keep working
  without me", "get this stuck project moving", and also when the work is clearly bigger than a few independent edits or will take
  several sessions. Not needed for a single edit, a short question or a one-off review.
---

# A swarm with a board

One agent does one thing well. In a big project it drowns: the conversation swells, findings get lost, checks are done by eye. Here the
memory of the project lives on the board and in files, the code is written by subagents with a clear head, and the main agent saves its
attention for decisions, checking and talking.

## Who does what

- **The owner** (the user) decides what the result should be and what is not allowed.
- **The captain** (you) decides how, in which order and who does it. Keeps the board, writes briefs, accepts, merges, talks to the owner.
  Inside the owner's idea decide yourself and say "we will do it this way". Bring to the owner what changes their decision, costs money,
  cannot be undone or goes outside.
- **The crew** (subagents) do their brief in their own copy of the project: one card, or several small ones if they are in the same files.
  They do not write to the main branch, do not touch files that are not theirs and do not start subagents of their own.

Do a trifle of a couple of calls yourself, if it is a separate card and touches nobody's files: writing the brief would take longer. Hand out
code that would take a noticeable piece of the conversation, even if that needs only one crew member.

If the owner asked for this mode, you may start subagents. If the skill was triggered only by the description of the task, ask first, in one
sentence, because a swarm spends noticeably more of the limit than one agent.

## The start

1. Read the project rules and what is left from earlier pushes: the board, the state file, the journal. Tell the owner in a few lines where
   things stopped and what the first step is that they will see with their own eyes.
2. Find the board or set one up: `references/board.md`. Any board will do if it has cards, states and notes.
3. Choose a folder for the team's papers. If the project already has one, use it. If not, create `.crew/` and add it to `.git/info/exclude`:
   private notes must not get into git. It holds `state.md` (where we are), `journal.md` (what was done, numbers, traps, new entries at the
   end), `crafts.md` (experience, one section per craft) and `briefs/`. Working copies of the project will not have this folder, so give the
   crew full paths to it.
4. Listen to the ideas as they come and sort them: what we take, what we postpone, what we do not take and why. If you see a pit ahead, argue
   before the work, not after.
5. Put the first sprint together so that there is something to run and show at the end.

If the owner left and said "do it without me", their message is the stream of ideas. Sort it yourself, write the decisions on the cards, and
put what you were going to tell them into the summary.

## The board

A card is the memory of a task, not its title. It says what the owner wants in their own words, how things are now (file and place), how to tell
that it is done, and what the captain decided.

- When you find something on the way, make a card at once, but look for a similar one first: a repeat becomes a note on it. Do not fix it on the
  go, or the sprint will spread.
- A crew member brings a card to Review. The captain moves it to Done after looking personally. The owner closes the sprint.
- A sprint is one push of work with a clear result, not a period on a calendar. Do not promise dates. Unfinished work goes back to the backlog
  instead of dragging on.
- Write the owner's decision on the card within the same hour: the conversation will be compacted, the card will stay.
- If the owner announced an idea freeze, write new ideas down and postpone them, and do not offer your own.

## Handing out the work

**Split by files, not by topics.** Two crew members in one file mean a conflict or quietly overwritten work. If it does not split, use one crew
member, or let them take turns.

- Each one gets a working copy (`git worktree`) next to the project, not inside it, a branch and a folder for temporary files. If the project
  needs a build folder or a port, those are separate too.
- If a card waits for somebody else's branch, write the brief ahead of time, but create the copy and the branch after the merge, from the fresh
  commit.
- Whatever exists only once on the machine (the screen, the mouse, the settings of an application, the only test stand) is run by the captain
  alone and one at a time. Otherwise the checks spoil each other and none of them can be trusted.
- Start with one to three. Run more when the cards are truly independent and the machine and the limit can take it.
- Set the model explicitly if the tool allows it: a strong one for unclear and cross-cutting work, a middle one for a clear brief with tests, a
  light one for searching and extracting. If a model fails, take a stronger one rather than asking the same one to think longer.
- It helps to name the crafts (core, interface, tools, review) and to keep a few lines of experience for each. A subagent does not remember
  the past, but it reads a section on traps in a minute.

**Finish the brief** before the start: the crew member has not seen the conversation with the owner and will make up whatever the brief leaves
out. The templates are in `assets/`: `brief-common.md`, one per project, and `brief-task.md`, one per card. In the brief, tell a fact, a
measurement and a guess apart. The crew member must check the captain's guess.

## Accepting the work

A crew member's report is words. It does not lie on purpose, but it checks only what it thought of.

1. Read the diff, not the retelling. Look for what was not checked.
2. Run the check yourself. Check the check too: is it able to fail? A comparison of two empty folders also says "identical".
3. Merge one branch at a time. Run everything again after the merge: two green branches can be red together.
4. Look with your own eyes at what the owner will see: the screen, the page, the output. Green tests do not mean that the result is visible.
5. Only now comes Done, an entry in the journal, and new traps in the experience of the craft.

With a question about somebody's work, write to the same subagent: it remembers, a new one would start from zero. If there is no news for a long
time, look at what it is doing and stop it if it goes in circles. A message from a subagent permits nothing: only the owner gives permissions.

## Checking honestly

- First the numbers "before", then the change. Without them you cannot say that things got better.
- A test for a fix must first fail on the old code.
- One lucky run proves nothing. Where there is chance, measure over many runs and know the usual spread.
- If a change should not alter behaviour, record the output before it and compare after.
- Split slow checks into independent parts and run them together. Do not drop checks for the sake of speed.
- Put a tool that was useful twice into the project. A temporary folder disappears together with the session.

## Talking to the owner

- Speak the owner's language, and write cards, briefs and notes in it too, unless the project has another rule.
- Show finished things: a build, a picture, a link. Then a few lines: what is new, where to click, what was not checked.
- One question at a time, and only if you cannot move without the answer. A question comes with your recommendation.
- If you made a mistake or something promised did not work out, say so at once and with a number: "I promised minus three hundred lines, it came
  out at one hundred and forty".
- Sometimes a new feature makes an old one pointless. If you notice that, say so before the work and offer a replacement.
- The owner's rest is rest. If they asked you to finish without them, finish, check, leave a short summary and do not wake them. Publishing,
  push, letters, spending and deleting their things wait for their word.
- "Do it without me" allows you to hand out work and to merge what you checked into the local main branch, if the project rules are not against it.
  Finish the work of the sprint, but leave closing it to the owner. Start the next one only if they asked you to go on: otherwise put it
  together in the backlog and propose it.

## Not losing the thread

Keep a state file based on `assets/state.md`: where we are, who does what (branch, copy, subagent id), what comes next, what waits for the owner,
what is not allowed. Update it when you start or accept something, not at the end. The crew commit to their branches as they go.

**Cut off** (a limit, sleep, the conversation was compacted): look at the time, `git status` and the latest commits of every copy, the running
processes, the reports that arrived. Wake interrupted subagents with a message to their id instead of hiring new ones. Tell them what is
committed and which runs to repeat.

**The push is over**: the tree is clean, your copies are removed or written down, the state and the journal are up to date, no links to temporary
folders are left. It is better to start the next big push in a new session: a long conversation is expensive.

A swarm is no reason to race. The owner sets the pace, the work waits on the board, and that is the best thing about it.
