# LightVPM

A light task board for a small team of one human and several AI agents. The human drags cards in a browser, the agents work
with the same cards from the command line, and the rules are the same for everybody. It runs on your machine and needs only
[Node.js](https://nodejs.org) 24 or newer: no packages to install, no build, no account.

![The board: backlog on the left, the running sprint on the right](docs/board.png)

There are three roles:

- **Owner**: the human. Decides what is being made, answers questions, looks at demos.
- **Captain**: the lead agent you talk to. Plans the work, hands it out, checks the results.
- **Crew**: helper agents started by the captain. Each one does its own card and brings it to review.

If you are an agent, read [AGENTS.md](AGENTS.md) next. If you want your agent to run the whole project this way on its own, take
[the skill](#the-skill): it has the board inside.

## Quick start

1. Clone this repository, or download and unpack a release, anywhere outside your projects.

2. Create a board for your project. The key is a short name you will use in commands:

   ```
   cd path/to/my-app
   node path/to/LightVPM/lvpm.ts init --key my-app --name "My App"
   ```

3. Open the board: double-click `LightVPM.cmd` on Windows, run `sh lightvpm.sh` on macOS and Linux, or

   ```
   node path/to/LightVPM/lvpm.ts serve --open
   ```

4. Tell your agent to read `AGENTS.md` from the LightVPM folder. It explains how to run the board together with you.

The board lives at http://127.0.0.1:8425/ and stops together with its window. Only your own machine can open it. Changes made
by agents appear in a couple of seconds. Agents do not need the board to be open: commands work with the database directly.

LightVPM is developed and tested on Windows. macOS and Linux are supported in the code but have not been tried yet.

## The board

- **Sprint.** While no sprint is running, this is where you put one together. When it runs, this is the kanban. The backlog is
  always on the left.
- **Gantt.** What comes after what, in hours from now. There are no dates, on purpose.
- **Milestones and releases.** Drag tasks between them.
- **Waiting for you.** The yellow button at the top: questions and demos that need your answer.
- **Archive.** Past sprints and dropped tasks. Dropped tasks can be restored from there.

Click a card to see its description, links and history. Fields save themselves when you leave them.

## How it works

- There is one live sprint at a time. A sprint is one push of work, not a period on a calendar.
- A task taken into a running sprint is marked "unplanned". A task that went back to the backlog is marked "returned".
- `take` refuses a task that belongs to somebody else or waits for another one. Two agents can never take the same task. The owner
  can move anything on the board and only gets a warning.
- Crew members bring a task to Review. They cannot accept it, call a demo, start or finish a sprint, close or delete a milestone.
- Demo is for showing the owner something the captain is unsure about or proud of. It is not a mandatory step. When there is nothing
  to show, the column shrinks to a strip.
- Nothing gets deleted except milestones, and their tasks stay. Tasks you no longer want go to Dropped.
- An estimate is either yours, or based on finished tasks with a common tag (at least two are needed), or honestly unknown. Unknown
  tasks are dashed on the Gantt chart, one hour long, and are left out of the sums.
- Time spent is counted while a card is in Doing. See [Time](#time).

A role is only a name passed in `--who`. The rules keep honest agents from mistakes, they are not protection against a hostile one.

## Commands

`node path/to/LightVPM/lvpm.ts help` lists everything. The ones you will see most often:

| Command | What it does |
|---|---|
| `board`, `next`, `show 12`, `log` | the sprint, what can be taken now, one card, recent events |
| `list --col backlog --find word` | search |
| `add "Title" --tags "ui" --hours 2` | a new task in the backlog, `--col todo` puts it into the sprint |
| `edit 12 --body "..."` | change fields |
| `block 12 --by 7` | 12 cannot start until 7 is done |
| `take 12`, `review 12 --note "..."` | start, finish |
| `ask 12 "..."`, `answer 12 "..."` | a question to the owner and the answer |
| `demo 12 "what to look at"` | show it to the owner |
| `done 12` | accept |
| `sprint start`, `sprint finish --rest next` | unfinished tasks go to the backlog or to the next sprint |
| `milestone add "Name" --kind release` | a milestone or a release |

Every command accepts:

- `--project my-app`: which board. Not needed inside the project folder. A separate working copy (`git worktree`) lies outside of it,
  so there the key is required. `LVPM_PROJECT` does the same.
- `--who crew-1`: who is acting. Without it the command is signed by the captain. `LVPM_WHO` does the same.
- `--json`: machine-readable output for the commands that show something.

## The skill

[`kanban-swarm-mode`](skills/kanban-swarm-mode/SKILL.md) teaches an agent the whole way of working around the board: it becomes the captain, puts
sprints together, hands cards out to subagents in separate working copies, checks and merges their work, and shows you finished results.

Download `kanban-swarm-mode.skill` from the [latest release](../../releases/latest). It is a zip archive with LightVPM inside, so you need
nothing else but Node.js.

- **Claude Code**: unpack it into `~/.claude/skills/`, so that you get `~/.claude/skills/kanban-swarm-mode/SKILL.md`.
- **Claude app**: upload the file where you manage your skills.
- **Another agent**: unpack it anywhere and tell the agent to read `SKILL.md`. It has to be able to start helper agents.

Then say something like "put a team together and run this project in sprints".

A team of agents spends noticeably more tokens than one agent, so the skill asks before it starts one, unless you asked for it yourself.

## Settings

Create `settings.json` next to `lvpm.ts`. The file and every field in it are optional. These are the defaults:

```json
{
  "lang": "en",
  "port": 8425,
  "owner": "owner",
  "captain": "captain",
  "crew": "crew"
}
```

- `lang`: `en` or `ru`. To add a language, copy `lang/en.js` and translate it.
- `owner`, `captain`: the names shown on cards and in the history.
- `crew`: how the names of helpers begin. With `crew` these are `crew-1`, `crew-tests` and so on, and the limits above apply to them.

`LVPM_PORT` overrides the port. Restart the board after changing the settings.

## Where the data is

- **Tasks** are in `.lightvpm/board.db` inside your project, an SQLite file. The folder hides itself from git.
- **Backups** are in `board-backup/` next to it: one per day, made when the board is opened and when a sprint finishes. The last
  10 are kept. To go back, close the board and put a copy in place of `board.db`.
- **The list of projects** is in `projects.json` next to `lvpm.ts`. To forget a project, remove its lines from there.

To keep the database elsewhere, run `init --key my-app --board notes/board.db`. The path is relative to the project. In that case check
yourself that it does not get into git. Running `init` again changes only what you pass and does not move existing data.

## Time

The time is there out of curiosity, not for reports. While a card is in Doing, LightVPM looks at the timestamps in the agent's session
logs and adds them up without pauses longer than 20 minutes. It reads nothing else from the logs and sends nothing anywhere.
Agents working on the same project at the same moment are not told apart.

By default it looks in the folder where Claude Code keeps the logs of your project. For another agent, pass a folder with `.jsonl`
files that contain `"timestamp":"..."` fields: `init --key my-app --sessions path/to/logs`. Without logs a card gets the time that
passed, two hours at most per visit to Doing.

## Updating

```
git pull
```

Then restart the board. Your settings, the list of projects and the tasks are not in this repository, so an update does not touch them.

## Inside

| File | What is there |
|---|---|
| `lvpm.ts` | commands |
| `src/store.ts` | the database and all the rules |
| `src/projects.ts` | the list of projects |
| `src/settings.ts` | settings and language |
| `src/activity.ts` | the time guess |
| `src/server.ts` | the board server |
| `lang/` | all texts, one file per language |
| `web/` | the page: `app.js`, `gantt.js`, `drag.js` |
| `test/` | checks, run with `node --test` |
| `skills/` | the skill, and `pack.mjs` that packs it together with the board |

## License

MIT, see [LICENSE](LICENSE).

---

<sub>Created by Anthropic Claude Opus 5.6 agent Vicky Hetling for Floe Hetling and his friends.</sub>
