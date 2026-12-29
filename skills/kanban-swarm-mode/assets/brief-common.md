# Common part of the brief: <project>

<One or two sentences: what the project is, what it is written in, where the main things are.> You do not see the conversation with the owner:
everything you need is here and in the brief of the card. First read <the project rules> and your section in <the file with the experience of the crafts>.

## Where you work

- Only in your own copy, its path and branch are in the brief. Do not edit the main folder, do not merge into the main branch, do not publish
  anything: the captain brings it all together.
- Keep changes narrow, touch other people's files line by line, add to the end of shared lists.
- Commit every time everything builds and the checks are green. <Rules for commit messages.>
- Put temporary files into your own subfolder. Do not delete what is not yours.
- Board: <command>. Take the card, and move it to Review at the end. The captain sets Done.
  <If the board is a file, only the captain edits it: replace this line with "write about the state in your report".>

## How to check

| What | Command | How long |
|---|---|---|
| Quick, along the way | <...> | <...> |
| Everything, once before the report | <...> | <...> |
| By eye | <how to run it without a window and take a picture> | <...> |

Split slow checks into parts and run them together, but no more than <N> heavy processes at once.

## What is not allowed

<Cross out what this project does not need: a console program has neither a window nor a mouse.>

- Moving the mouse, taking the focus, starting programs with a window.
- Stopping processes that you did not start.
- Starting subagents of your own.
- Running <what exists only once on the machine>: the captain does that.
- <Rules of the design that code must not break.>

Make small decisions yourself and list them. If a fork changes the design, take the simplest option that can be undone and tell about it.

## The report, up to 40 lines

1. Commits and the branch.
2. What changed for the user.
3. Checks in a table, with numbers.
4. What you decided yourself.
5. What failed, what was assumed, what was not checked.
6. Paths to pictures and measurements.
