// Russian texts. Every file in lang/ has the same keys, `node --test` checks that.
const num = n => String(Math.round(n * 10) / 10).replace('.', ',');
const hours = n => `${num(n)} ч`;
const count = (n, one, few, many) =>
  `${n} ${n % 10 === 1 && n % 100 !== 11 ? one : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 > 20) ? few : many}`;
const tasks = n => count(n, 'задача', 'задачи', 'задач');

export default {
  code: 'ru',
  locale: 'ru-RU',
  names: { owner: 'автор', captain: 'капитан', crew: 'мини' },
  columns: { backlog: 'Бэклог', todo: 'Взяли', doing: 'Делаем', review: 'Проверяем', demo: 'Демо', done: 'Готово', dropped: 'Не делаем' },
  kinds: { idea: 'идея', task: 'дело', bug: 'проблема' },
  marks: { milestone: 'веха', release: 'релиз' },
  num,
  hours,
  similar: (low, high) => `похожие ${num(low)}-${hours(high)}`,
  spent: h => `ушло ${hours(h)}`,
  waitsFor: list => `ждёт ${list}`,
  surprise: 'внезапно',

  // src/store.ts: refusals and history
  rules: {
    noTask: id => `Задачи #${id} нет`,
    noMilestone: id => `Вехи ${id} нет`,
    leadOnly: what => `${what} может только автор или капитан`,
    accept: 'Принимать в «Готово»',
    callDemo: 'Звать автора на демо',
    startSprint: 'Начать спринт',
    finishSprint: 'Закончить спринт',
    closeMilestone: 'Закрыть веху',
    deleteMilestone: 'Убрать веху',
    sprintName: n => `Спринт ${n}`,
    taskNeedsTitle: 'У задачи должно быть название',
    created: 'новая задача',
    noField: name => `Поле ${name} не правят`,
    hoursRange: 'Часы это число от 0 до 1000',
    kindIs: list => `Вид бывает ${list}`,
    fields: {
      title: 'название', body: 'описание', kind: 'вид', author: 'чья идея', assignee: 'кто делает', tags: 'метки',
      hours: 'прикидка, ч', spent: 'ушло, ч', milestone_id: 'веха',
    },
    empty: 'пусто',
    columnIs: list => `Колонки бывают ${list}`,
    planOnly: 'Спринт ещё не начат, задачу можно только взять в него',
    takeFromTodo: (id, col) => `#${id} сейчас в колонке «${col}», берут только из «Взяли»`,
    takenBy: (id, who) => `#${id} уже за ${who}`,
    stillWaits: (id, list) => `#${id} ждёт: ${list}`,
    emptyNote: 'Пустую заметку не пишем',
    noQuestion: id => `У #${id} вопроса нет`,
    selfWait: 'Задача не может ждать саму себя',
    loop: (blocker, blocked) => `Выйдет круг: #${blocker} уже ждёт #${blocked}`,
    nowWaits: (id, title) => `ждёт #${id} ${title}`,
    noLongerWaits: id => `больше не ждёт #${id}`,
    sprintNeedsName: 'У спринта должно быть название',
    sprintRunning: name => `«${name}» уже идёт`,
    sprintEmpty: 'В спринте пусто, сначала накидай задач',
    sprintStarted: name => `начат спринт «${name}»`,
    restIs: 'Несделанное уходит в backlog или next',
    sprintNotStarted: 'Спринт ещё не начат',
    leftover: (name, next) => `не успели в «${name}», ${next ? 'перешла в следующий' : 'вернулась в бэклог'}`,
    sprintFinished: (name, done, left) => `закончен спринт «${name}»: готово ${done}, осталось ${left}`,
    needsName: 'Нужно название',
    markIs: 'Бывает milestone или release',
    markAdded: (kind, name) => `${kind} «${name}»: заведено`,
    markDone: (kind, name) => `${kind} «${name}»: готово`,
    markReopened: (kind, name) => `${kind} «${name}»: снова в работе`,
    markDeleted: (kind, name) => `${kind} «${name}»: убрано`,
  },

  projects: {
    noFolder: dir => `Папки ${dir} нет`,
    badKey: 'Ключ проекта: латиница, цифры и дефис, например my-app',
    keyTaken: key => `Ключ ${key} уже занят`,
    unknown: key => `Проекта ${key} нет`,
    notHere: 'Не вижу проекта в этой папке, добавь --project',
    known: list => `Есть: ${list || 'пока никаких, заведи через init'}`,
  },

  cli: {
    help: ({ columns, kinds, owner, crew }) => `LightVPM: доска задач для человека, ведущего агента и его команды.

  serve [--open]                доска в браузере
  init --key my-app [--name ...] [--board файл] [--sessions папка]
                                завести доску для текущей папки
  projects                      какие проекты есть

  board                         спринт целиком
  next                          что можно взять прямо сейчас
  list [--col backlog] [--find слово]
  show 12                       карточка с историей
  log                           что происходило в проекте

  take 12                       взять в работу (откажет, если занята или ждёт другую)
  review 12 [--note "..."]      сделано, проверьте
  demo 12 "на что смотреть"     показать, решает ${owner}: повиснет в «Ждут тебя»
  done 12 [--note "..."]        принято (только автор и капитан)
  note 12 "..."                 заметка в историю
  ask 12 "..."                  вопрос, отвечает ${owner}, повиснет на карточке
  answer 12 "..."               ответ на вопрос

  add "Название" [поля]         новая задача: в бэклог, с --col todo сразу в спринт
  edit 12 [поля]                поправить
  move 12 todo                  ${columns}
  block 12 --by 7               12 не начать, пока не готова 7
  unblock 12 --by 7

  sprint start | finish [--rest backlog|next] | edit [--name ...] [--goal ...]
  milestone add "Название" [--kind release] [--goal ...] | done 3 | delete 3
  milestones

Поля: --title --body --kind ${kinds} --tags "звук, ядро" --hours 2 --spent 3
      --assignee --author --milestone 3
Общее: --who ${crew}-1 (или LVPM_WHO), --project my-app (или LVPM_PROJECT), --json, --force для take`,
    question: text => `ВОПРОС: ${text}`,
    needId: 'Нужен номер, например 12',
    planning: 'собираем',
    running: 'идёт',
    empty: 'Пусто',
    nothingFree: 'Сейчас брать нечего',
    nothingFound: 'Ничего не нашлось',
    ideaBy: who => `идея: ${who}`,
    milestone: name => `Веха: ${name}`,
    holds: list => `Держит: ${list}`,
    careful: list => `Осторожно, ещё не готово: ${list}`,
    finished: r => `Готово ${r.done}, осталось ${r.left}, внезапных ${r.surprise}, ушло примерно ${hours(r.spent)}`,
    sprintUsage: 'sprint start, finish или edit',
    milestoneAdded: id => `Веха ${id}`,
    milestoneUsage: 'milestone add, done или delete',
    ok: 'Готово',
    closed: 'закрыта',
    progress: (done, total) => `${done} из ${total}`,
    noMilestones: 'Вех нет',
    noCommand: cmd => `Команды ${cmd} нет, смотри help`,
    created: (key, file) => `Доска ${key} готова: ${file}`,
    refused: text => `Нельзя: ${text}`,
  },

  server: {
    tooLong: 'Слишком много текста',
    strangers: 'Чужим нельзя',
    needJson: 'Нужен JSON',
    noCommand: cmd => `Команды ${cmd} нет`,
    badMethod: 'Так не ходим',
    notFound: 'Такого нет',
    alreadyOpen: address => `Доска уже открыта: ${address}`,
    portTaken: port => `Порт ${port} занят другой программой, выбери свой в settings.json или LVPM_PORT`,
    started: address => `LightVPM: ${address}\nЗакроешь это окно, доска остановится.`,
  },

  // web/index.html: {{key}}
  page: {
    project: 'Проект',
    sprint: 'Спринт',
    gantt: 'Гант',
    marks: 'Вехи и релизы',
    archive: 'Архив',
    offline: 'Доска не отвечает. Запусти её снова, и страница подхватится сама.',
    backlog: 'Бэклог',
    newIdea: 'Новая идея, Enter',
    find: 'Найти',
    findInBacklog: 'Найти в бэклоге',
    kind: 'Вид',
    all: 'всё',
    ideas: 'идеи',
    tasks: 'дела',
    bugs: 'проблемы',
    planTitle: 'Собираем спринт',
    name: 'Название',
    goal: 'Ради чего',
    goalHint: 'Одна фраза: что изменится, когда закончим',
    start: 'Начать спринт',
    planColumn: 'Берём в спринт',
    planEmpty: 'Перетащи сюда карточки из бэклога',
    finish: 'Закончить спринт',
    todo: 'Взяли',
    doing: 'Делаем',
    review: 'Проверяем',
    demo: 'Демо',
    demoHint: 'Тестирование с заказчиком',
    done: 'Готово',
    ganttHint: 'Часы от «сейчас», примерно. Потяни за кружок справа к другой задаче, чтобы она ждала эту. За край полосы меняется прикидка, щелчок по стрелке убирает связь.',
    wholeBacklog: 'весь бэклог',
    zoom: 'Масштаб',
    small: 'мелко',
    medium: 'средне',
    large: 'крупно',
  },

  // web/app.js and web/gantt.js
  web: {
    look: 'посмотри',
    waitsOwner: 'ждёт автора',
    returned: n => `возвращалась${n > 1 ? ` ×${n}` : ''}`,
    tasks,
    about: h => `примерно ${hours(h)}`,
    noEstimate: n => `без оценки ${n}`,
    seen: (n, total) => `${n} из ${total}`,
    nothingFound: 'Ничего не нашлось',
    noIdeas: 'Идей пока нет',
    finishedOn: (name, day, results) => `${name} закончен ${day}: ${results}.`,
    noTasks: 'Пока ни одной задачи.',
    doneOf: (done, total) => `готово ${done} из ${total}`,
    results: r => [
      `готово ${r.done}`, r.left && `не успели ${r.left}`, r.surprise && `внезапных ${r.surprise}`, r.spent && `ушло примерно ${hours(r.spent)}`,
    ].filter(Boolean).join(', '),
    noMilestone: 'Без вехи',
    allSorted: 'Всё разложено',
    reachedOn: (kind, day) => `${kind === 'release' ? 'выпущен' : 'достигнута'} ${day}`,
    left: h => `осталось примерно ${hours(h)}`,
    longest: (h, atLeast) => `самая длинная цепочка ${atLeast ? 'от ' : ''}${hours(h)}`,
    earlier: 'Раньше',
    later: 'Позже',
    edit: 'Изменить',
    reopen: 'Вернуть в работу',
    reach: kind => (kind === 'release' ? 'Выпустить' : 'Достигнута'),
    dropHere: 'Перетащи сюда задачи',
    newMark: 'Новая веха или релиз',
    name: 'Название',
    markGoal: 'Что будет, когда дойдём',
    kind: 'Вид',
    add: 'Добавить',
    inbox: n => `Ждут тебя: ${n}`,
    inboxTitle: 'Ждут тебя',
    title: 'Название',
    close: 'Закрыть',
    body: 'Описание',
    waits: 'Ждёт',
    holds: 'Держит',
    pickTask: 'Номер или название',
    whichWaits: 'Какую задачу ждёт',
    whichHolds: 'Какую задачу держит',
    noteHint: 'Заметка в историю',
    note: 'Заметка',
    write: 'Записать',
    where: 'Где',
    assignee: 'Кто делает',
    tags: 'Метки, через запятую',
    estimate: 'Прикидка, часов',
    spent: 'Ушло, часов',
    milestone: 'Веха',
    author: 'Чья идея',
    drop: 'Не делаем',
    none: 'нет',
    unknown: 'не знаю',
    lookAndSay: 'Посмотри и скажи',
    question: 'Вопрос автору',
    answer: 'Ответ',
    sendAnswer: 'Ответить',
    accept: 'Принимаю',
    cutWith: id => `Убрать связь с #${id}`,
    manyMatch: 'Подходит несколько, выбери из списка',
    noSuchTask: 'Такой задачи нет',
    dropped: id => `#${id} отложена в «Не делаем»`,
    undo: 'Вернуть',
    stillWaits: (id, list) => `#${id} ещё ждёт ${list}`,
    unlinked: (blocked, blocker) => `#${blocked} больше не ждёт #${blocker}`,
    relink: 'Вернуть связь',
    restore: 'Вернуть',
    loose: 'Сделано между спринтами',
    archive: 'Архив',
    archiveEmpty: 'Пока пусто.',
    finishTitle: name => `Закончить «${name}»?`,
    finishRest: n => `Что делать с остальными (${n})?`,
    toBacklog: 'Вернуть в бэклог',
    toNext: 'Взять в следующий',
    finish: 'Закончить',
    keepGoing: 'Ещё поработаем',
    save: 'Сохранить',
    cancel: 'Отмена',
    deleteMark: 'Убрать, задачи оставить',
    closedWithRest: n => `Закрыто, хотя осталось: ${tasks(n)}`,
    noProjects: 'Проектов пока нет. В папке проекта: node <путь к LightVPM>/lvpm.ts init --key my-app',

    ganttEmpty: 'Пока пусто. Возьми задачи в спринт, положи их в веху или включи «весь бэклог».',
    whyNone: 'оценки нет, рисуем час',
    whySimilar: 'по похожим задачам',
    whyHand: 'прикидка',
    cut: (blocker, blocked) => `Убрать связь #${blocker} → #${blocked}`,
    now: 'сейчас',
  },
};
