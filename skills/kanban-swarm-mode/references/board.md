# The board

The skill does not care which program it is. It needs five things: a card with a number, a state, notes on a card, a "waits for another one" link,
and a way to read and change all this with commands. Where to look, in this order:

1. **There already is a board** in the project rules, in its papers or in the tracker of the repository. Use it and do not start a second one.
2. **LightVPM** comes with this skill, in the `lightvpm/` folder: a board in the browser for the owner and commands for the agents. It works
   offline and needs only Node 24 or newer. This is the default if the project has no board of its own. How to install it is below.
3. **An external tracker** (GitHub Issues, Jira, Linear), if the project lives there and you have access to it. Other people see it: before you
   create, change or close cards, ask the owner once for the whole push. Do not write private things and rough thoughts there.
4. **A `board.md` file** in the folder with the team's papers, if there is neither a tracker nor Node 24. A sample is below.

## States

| State | Who moves it there | Meaning |
|---|---|---|
| Backlog | anyone | written down, not promised |
| To do | the captain | we will do it in this sprint |
| Doing | a crew member or the captain | taken, the card has someone in charge |
| Review | a crew member | "I have finished", not a fact yet |
| Demo | the captain | needs the owner's eye; not for every card |
| Done | the captain | looked at it personally, merged |
| Dropped | the owner or the captain | with a reason, do not erase it from the history |

Keep the important things at the top of the backlog. If a card waits for another one, write that down, or somebody will take it too early.

## A card

```
#12 Undo does not bring back a deleted row · bug · [editor]
Owner: "I pressed undo and the row did not come back, although the counter did".
Now: src/history.js:40, the deletion is not written to the history. Checked at a1b2c3d.
Done when: the row is back after undo, and there is a test that fails without the fix.
Captain decided: fix redo with the same card, the code is shared.
```

Put trifles of the same kind into one collecting card, not into ten cards of one line each.

## LightVPM

**Install it once per machine.** Look for an existing one first: the path may be written in the rules of the user or the project. If there is
none, copy the `lightvpm/` folder from the skill to a permanent place, for example `~/lightvpm`. Do not run it from inside the skill: the list of
projects and the settings are stored next to `lvpm.ts`, and an update of the skill would erase them. Tell the owner where you put it and write
the path into the project rules.

If the skill has no `lightvpm/` folder, it was taken straight from the LightVPM repository. The program is the repository itself: use that copy.

The board speaks English by default. For Russian, create `settings.json` next to `lvpm.ts`:

```json
{ "lang": "ru", "crew": "crew" }
```

Whenever you set `lang`, set `crew` too. The board recognises the crew by this beginning of the name, and each language has its own default. A name
that begins differently gets the captain's rights, and the crew member could accept its own work.

**Create a board for the project:** `cd <project> && node ~/lightvpm/lvpm.ts init --key my-app --name "My App"`. The database goes to `.lightvpm/`, a
folder that hides itself from git. Tell the owner how to open the board: `LightVPM.cmd` on Windows, `sh lightvpm.sh` elsewhere, the address is
http://127.0.0.1:8425/. The commands do not need the board to be open. If the owner has already started it, do not restart it.

**The main commands**, the rest is in `help` and `lightvpm/README.md`:

```
board · next · list --find word · show 12
add "Title" --kind bug --tags "core" --body "..."
move 12 todo · block 12 --by 7 · sprint start
take 12 · note 12 "..." · ask 12 "a question to the owner" · review 12 --note "..."
demo 12 "what to look at" · done 12
```

**For the brief of a crew member, as is**, with the real path, key, number and name:

```
Board: node ~/lightvpm/lvpm.ts <command> --project my-app --who crew-1
1. show 12, then take 12. If it refuses, do not work around it, tell the captain.
2. Need a decision from the owner: ask 12 "question". Found something important: note 12 "...".
3. Finished: review 12 --note "what I did, what I checked, what I did not check". The captain accepts it.
```

`--project` is needed because the board cannot be found from a separate copy (`git worktree`). The shell spoils long texts with quotes, `$` and
backticks: use single quotes and read the card again afterwards.

`lightvpm/AGENTS.md` also has advice for the captain. It is about the same things as this skill. Where they differ, follow the skill.

## A file instead of a program

Only the captain edits it, the crew send their state in a report: two writers in one file would overwrite each other.

```
# Board: <project>            Next number: 14

## Sprint "<the result in words>"
### To do
### Doing
- #12 Undo does not bring back a row · craft: core · branch t-undo
### Review
### Demo
### Done
- #9 ...

## Backlog
- #13 ... (waits for #12)

## Dropped
- #5 ..., because ...

## Cards
### #12 Undo does not bring back a deleted row
<the body as in the sample above, dated notes below it>
```
