(() => {
  const states = [
    ['present', 'Был', 'check'],
    ['absent', 'Не был', 'x'],
    ['late', 'Опоздал', 'clock'],
    ['early', 'Ушёл', 'log-out'],
    ['excused', 'Уважительная причина', 'file-text']
  ];
  const statusText = { present: 'Присутствует', absent: 'Отсутствует', late: 'Опоздал', early: 'Ушёл раньше', excused: 'Уважительная причина', '': 'Без отметки' };
  const hasMinutes = status => status === 'late' || status === 'early';
  const clean = s => s.toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();
  const dayString = d => new Date(d + 'T12:00:00Z').toLocaleDateString('ru', {day:'numeric', month:'long', year:'numeric', timeZone:'UTC'}).replace(' г.', '');
  function adjacentDay(date, delta) {
    const d = new Date(date + 'T12:00:00Z');
    d.setUTCDate(d.getUTCDate() + delta);
    return d.toISOString().slice(0, 10);
  }

  // Keep per-field changes inside the same journal as the marks. A bulk action
  // stays atomic, and the history never contains copies of unrelated notes.
  const emptyMark = () => ({status:'', note:'', answers:0});
  const markFields = {
    status: value => Object.hasOwn(statusText, value),
    answers: value => Number.isSafeInteger(value) && value >= 0,
    minutes: value => value === null || (Number.isSafeInteger(value) && value >= 1),
    grade: value => value === null || /^[2-5]$/.test(value),
    note: value => typeof value === 'string',
    debt: value => value === null || typeof value === 'string'
  };
  const undoBytes = entries => new TextEncoder().encode(JSON.stringify(entries)).length;
  const undoLimit = 64 * 1024;
  window.validJournalUndo = group => {
    if (group.journalUndo === undefined) return true;
    const entries = group.journalUndo;
    if (!Array.isArray(entries) || entries.length > 100 || undoBytes(entries) > undoLimit) return false;
    const ids = new Set(group.students.map(s => s.id));
    return entries.every(entry => {
      if (!entry || typeof entry.key !== 'string' || !/^\d{4}-\d\d-\d\d\|[a-z0-9-]+$/i.test(entry.key) ||
          !Number.isSafeInteger(entry.index) || entry.index < 0 ||
          !Array.isArray(entry.changes) || !entry.changes.length) return false;
      const h = entry.history;
      if (h !== undefined && (!h || typeof h.title !== 'string' || typeof h.type !== 'string' ||
          ![h.start,h.end].every(v => typeof v === 'string' && /^\d\d:\d\d$/.test(v)))) return false;
      const seen = new Set();
      return entry.changes.every(change => {
        if (!Array.isArray(change) || change.length !== 2) return false;
        const [id, fields] = change;
        if (!ids.has(id) || seen.has(id) || !fields || !Object.keys(fields).length) return false;
        seen.add(id);
        return Object.entries(fields).every(([field, pair]) =>
          Object.hasOwn(markFields,field) && Array.isArray(pair) && pair.length === 2 &&
          pair.every(value => (value === null || ['string','number'].includes(typeof value)) && markFields[field](value)));
      });
    });
  };

  function remember(group, entry) {
    const entries = group.journalUndo || [];
    // Extremely large batches or legacy fields outside the new schema must
    // never make the saved journal itself unreadable on the next launch.
    if (!window.validJournalUndo({students:group.students, journalUndo:[entry]})) {
      group.journalUndo = entries.filter(previous => previous.key !== entry.key);
      return false;
    }
    entries.push(entry);
    if (entries.length > 100) entries.shift();
    // Drop whole older actions first, never half of a bulk change.
    while (entries.length && undoBytes(entries) > undoLimit) entries.shift();
    group.journalUndo = entries;
    return true;
  }

  window.renderJournal = function renderJournal(root, date, lessonId) {
    const { esc, icon, go, toast, save } = window.api;
    const group = api.group();
    date = date || api.date();
    const lessons = api.lessons(date);
    // Clearing the last mark of a past, removed lesson would otherwise also
    // remove the only way to navigate back to its undo action after reload.
    for (const entry of group.journalUndo || []) {
      if (!entry.wasArchived || !entry.history || !entry.key.startsWith(date + '|')) continue;
      const id = entry.key.split('|')[1];
      if (!lessons.some(l => l.id === id)) lessons.push({...entry.history, id, archived:true});
    }
    const now = new Date().toTimeString().slice(0,5);
    const lesson = lessons.find(l => l.id === lessonId) ||
      (date === api.date() && lessons.find(l => !l.archived && l.end > now)) || lessons[0];
    const key = date + '|' + lesson?.id;
    const marks = () => group.marks[key] || {};
    const students = group.students.filter(s => !s.archivedFrom || date < s.archivedFrom || marks()[s.id]);
    const weekday = new Date(date + 'T12:00:00Z').toLocaleDateString('ru', {weekday:'long',timeZone:'UTC'});
    const today = date === api.date();
    const page = document.createElement('div');
    page.className = 'jr-page';
    root.replaceChildren(page);
    const $ = sel => page.querySelector(sel);
    const hint = str => 'aria-label="' + esc(str) + '" title="' + esc(str) + '"';

    page.innerHTML = `
      <section class="panel jr-pickers" aria-label="Занятие">
        <div class="jr-date">
          <button type="button" class="jr-icon" data-dir="-1" ${hint('Предыдущий день')}>${icon('chevron-left',18)}</button>
          <label class="jr-date-label">
            ${icon('calendar-days',20)}
            <span><small>${today ? 'Сегодня, ' + weekday : weekday}</small><strong>${dayString(date)}</strong></span>
            <input type="date" min="0001-01-01" max="9999-12-31" value="${date}" aria-label="Дата занятия">
          </label>
          <button type="button" class="jr-icon" data-dir="1" ${hint('Следующий день')}>${icon('chevron-right',18)}</button>
          ${today ? '' : '<button type="button" class="jr-today">Сегодня</button>'}
        </div>
        ${lesson ? `<label class="jr-subject">
          <small>${lesson.archived ? 'Архив' : 'Пара'}${lesson.room ? ' · ' + esc(lesson.room) : ''}${lesson.type ? ' · ' + esc(lesson.type) : ''}${lesson.teacher ? ' · ' + esc(lesson.teacher) : ''}</small>
          <select aria-label="Выберите пару">${lessons.map((l,i) => `<option value="${i}" ${l === lesson ? 'selected':''}>${esc(l.start || '')}${l.end ? '–'+esc(l.end) : ''} · ${esc(l.title)}</option>`).join('')}</select>
        </label>` : ''}
      </section>
      <section class="panel jr-board" aria-label="Посещаемость"></section>`;

    page.querySelectorAll('[data-dir]').forEach(b => {
      const next = adjacentDay(date, Number(b.dataset.dir));
      b.disabled = next < '0001-01-01' || next > '9999-12-31' || next.startsWith('+');
      b.onclick = () => go('journal', next);
    });
    if (!today) $('.jr-today').onclick = () => go('journal', api.date());
    const dateInput = $('.jr-date input');
    dateInput.onchange = () => {
      if (dateInput.value && dateInput.validity.valid) go('journal', dateInput.value);
      else dateInput.value = date;
    };
    if (lesson) $('.jr-subject select').onchange = e => go('journal', date, lessons[e.target.value].id);

    const board = $('.jr-board');
    if (!lesson || !students.length) {
      board.innerHTML = `<div class="jr-empty">
        <div>${icon(!lesson ? 'calendar-plus':'users',26)}</div>
        <h2>${!lesson ? 'На этот день нет пар' : 'На эту дату в группе нет студентов'}</h2>
        <p>${!lesson ? 'Выберите другую дату или добавьте занятие в расписание.' : 'Добавьте студентов в группу, чтобы отмечать посещаемость.'}</p>
        <button type="button" class="btn primary">${!lesson ? 'Открыть расписание' : 'Открыть группу'}</button>
      </div>`;
      const start=board.querySelector('button');
      if(!lesson){start.dataset.action='newlesson';start.textContent='Добавить пару'}
      else start.onclick=()=>go('group',date);
      return;
    }
    let temporaryUndo = null;
    const lastChange = () => temporaryUndo || group.journalUndo?.filter(entry => entry.key === key).at(-1);
    let rollActive = false, rollIndex = 0, jumpIndex = -1;
    const record = i => marks()[students[i].id] || emptyMark();
    const initials = s => esc(s.trim().split(/\s+/).slice(0,2).map(p=>p.charAt(0)).join('').toLocaleUpperCase('ru'));

    board.innerHTML = `
      <div class="jr-progress">
        <button type="button" class="jr-progress-jump"></button>
        <button type="button" class="jr-progress-undo">${icon('undo-2',17)} Отменить</button>
      </div>
      <div class="jr-summary">
        <div class="jr-title">
          <h2>Посещаемость</h2>
          <span aria-live="polite" class="jr-count"></span>
        </div>
        <div class="jr-actions">
          <button type="button" class="btn jr-undo" ${hint('Отменить последнее изменение')}>${icon('undo-2',17)}<span>Отменить</span></button>
          <button type="button" class="btn primary jr-all">${icon('check-check',18)}<span>Отметить всех</span></button>
        </div>
      </div>
      <div class="jr-meter" aria-hidden="true">${states.map(([s])=>'<i class="jr-'+s+'"></i>').join('')}</div>
      <div class="jr-commands">
        <button type="button" class="btn jr-roll-toggle" aria-pressed="false">${icon('list-checks',17)}<span>Перекличка</span></button>
        <button type="button" class="btn jr-jump">${icon('skip-forward',17)}<span>К неотмеченным</span></button>
        <button type="button" class="btn jr-bulk">${icon('layers',17)}<span>Массовая отметка</span></button>
      </div>
      <section class="jr-roll" aria-label="Перекличка" hidden>
        <div class="jr-roll-head">
          <span class="jr-roll-position" aria-live="polite"></span>
          <div class="jr-roll-nav">
            <button type="button" class="jr-icon" data-roll="-1" ${hint('Предыдущий студент')}>${icon('chevron-left',18)}</button>
            <button type="button" class="jr-icon" data-roll="1" ${hint('Следующий студент')}>${icon('chevron-right',18)}</button>
          </div>
        </div>
        <div class="jr-roll-card"></div>
        <div class="jr-roll-keys">Клавиши 1–5 ставят отметку, стрелки переключают студентов</div>
      </section>
      <div class="jr-tools">
        <label class="jr-search">${icon('search',17)}<input type="search" placeholder="Поиск студента" aria-label="Поиск студента"></label>
        <select class="jr-filter" aria-label="Фильтр по отметкам">
          <option value="all">Все студенты</option>
          <option value="">Без отметки</option>
          <option value="present">Присутствуют</option>
          <option value="absent">Отсутствуют</option>
          <option value="late">Опоздали</option>
          <option value="early">Ушли раньше</option>
          <option value="excused">По уважительной</option>
          <option value="grade">Есть оценка</option>
          <option value="debt">Есть долг</option>
        </select>
      </div>
      <div class="jr-cols jr-labels" aria-hidden="true"><span>Студент</span><span>Отметка</span><span>Ответы</span><span>Детали</span></div>
      <ul class="jr-list"></ul>
      <div class="jr-no-match" hidden><p>Нет студентов по этим условиям</p><button class="btn" type="button">Сбросить фильтры</button></div>
      <dialog class="jr-dialog" aria-labelledby="jr-note-name">
        <form>
          <div class="jr-line"><h2 id="jr-note-name"></h2><button class="jr-icon" type="button" data-close ${hint('Закрыть')}>${icon('x',19)}</button></div>
          <div class="jr-detail-grid">
            <label>Оценка<select name="grade"><option value="">Без оценки</option>${['2','3','4','5'].map(grade => `<option>${grade}</option>`).join('')}</select></label>
            <label class="jr-minutes"><span></span><input type="number" name="minutes" min="1" step="1" placeholder="Минуты"></label>
          </div>
          <label>Долг<input name="debt" maxlength="2000" placeholder="Что нужно сдать"></label>
          <label>Заметка к паре<textarea name="note" rows="3" maxlength="2000" placeholder="Причина или комментарий"></textarea></label>
          <div class="jr-actions"><button type="button" class="btn" data-close>Отмена</button><button type="submit" class="btn primary">Сохранить</button></div>
        </form>
      </dialog>
      <dialog class="jr-dialog jr-confirm" aria-labelledby="jr-confirm-title">
        <form>
          <h2 id="jr-confirm-title">Массовая отметка</h2>
          <label>Отметка<select name="status">${states.map(([s]) => `<option value="${s}">${statusText[s]}</option>`).join('')}</select></label>
          <label>Кого отметить<select name="scope"><option value="empty">Только без отметки</option><option value="all">Всю группу</option></select></label>
          <p class="jr-bulk-count" aria-live="polite"></p>
          <div class="jr-actions">
            <button type="button" class="btn" data-close>Отмена</button>
            <button type="submit" class="btn primary">Применить</button>
          </div>
        </form>
      </dialog>`;

    const list = $('.jr-list'), q = $('.jr-search input'), filter = $('.jr-filter');
    const noteDialog = $('.jr-dialog'), confirm = $('.jr-confirm');
    const roll = $('.jr-roll'), rollCard = $('.jr-roll-card');
    const rows = students.map((student,i) => {
      const row = document.createElement('li');
      row.className = 'jr-cols jr-row';
      row.dataset.index = i;
      row.innerHTML = studentCard(student);
      list.append(row);
      return row;
    });

    function studentCard(student) {
      return `
        <div class="jr-student"><span class="jr-avatar">${initials(student.name)}</span><div><strong>${esc(student.name)}</strong><small></small></div></div>
        <div class="jr-choices" role="group" aria-label="Отметка для ${esc(student.name)}">
          ${states.map(([s,label,glyph]) => `<button type="button" class="jr-option jr-${s}" data-status="${s}" ${hint(statusText[s] + ' · ' + student.name)}>${icon(glyph,16)}<span>${s==='excused'?'Уваж.':label}</span></button>`).join('')}
        </div>
        <div class="jr-stepper">
          <button type="button" data-step="-1" ${hint('Убрать ответ · ' + student.name)}>${icon('minus',14)}</button>
          <output aria-label="Ответы"></output>
          <button type="button" data-step="1" ${hint('Добавить ответ · ' + student.name)}>${icon('plus',14)}</button>
        </div>
        <button class="jr-icon jr-note" type="button" data-note ${hint('Детали · ' + student.name)}>${icon('notebook-pen',17)}</button>`;
    }

    function syncRow(i, row = rows[i]) {
      const {status, note, answers, minutes, grade, debt} = record(i);
      const time = hasMinutes(status) && minutes ? ' · ' + minutes + ' мин' : '';
      row.querySelector('small').textContent = [
        (statusText[status] || statusText['']) + time, grade && 'Оценка ' + grade, debt && 'Долг: ' + debt, note
      ].filter(Boolean).join(' · ');
      row.querySelector('small').title = row.querySelector('small').textContent;
      row.querySelectorAll('[data-status]').forEach(b => b.setAttribute('aria-pressed', b.dataset.status === status));
      row.querySelector('output').textContent = answers || 0;
      row.querySelector('[data-step="-1"]').disabled = !answers;
      row.querySelector('[data-step="1"]').disabled = answers >= 999;
      row.querySelector('[data-note]').classList.toggle('jr-noted', Boolean(note || minutes || grade || debt));
      row.querySelector('[data-note]').title = 'Детали · ' + students[i].name;
    }
    function refresh() {
      const stats = Object.fromEntries([...states.map(([status]) => [status, 0]), ['', 0]]);
      const search = clean(q.value);
      const details = {grade:0, debt:0};
      let shown = 0;
      rows.forEach((row,i) => {
        const mark = record(i);
        const s = Object.hasOwn(stats, mark.status) ? mark.status : '';
        stats[s]++;
        if (mark.grade) details.grade++;
        if (mark.debt) details.debt++;
        const matches = filter.value === 'all' || filter.value === s || Boolean(Object.hasOwn(details, filter.value) && mark[filter.value]);
        row.hidden = !matches || !clean(students[i].name).includes(search);
        if (!row.hidden) shown++;
      });
      $('.jr-count').textContent = 'Отмечено ' + (rows.length - stats['']) + ' из ' + rows.length;
      states.forEach(([s]) => $('.jr-meter .jr-'+s).style.width = 100 * stats[s] / rows.length + '%');
      const last = lastChange();
      $('.jr-undo').disabled = !last;
      $('.jr-all').disabled = !bulkChanges('present','empty').length;
      $('.jr-all span').textContent=stats['']===rows.length?'Все были':'Остальные были';
      $('.jr-progress-jump').textContent=stats['']?'Без отметки · '+stats['']+' →':'Готово · '+rows.length+' из '+rows.length;
      $('.jr-progress-jump').disabled=!stats[''];
      $('.jr-progress-undo').disabled=!last;
      const undoLabel = last ? 'Отменить последнее изменение. Студентов — ' + last.changes.length : 'Нет изменений для отмены';
      for (const button of [$('.jr-progress-undo'), $('.jr-undo')]) {
        button.title = undoLabel;
        button.setAttribute('aria-label', undoLabel);
      }
      $('.jr-roll-toggle span').textContent=rollActive?'К списку':'Перекличка';

      $('.jr-jump').disabled = !stats[''];
      $('.jr-tools').hidden = rollActive;
      list.hidden = rollActive;
      $('.jr-no-match').hidden = rollActive || !!shown;
      $('.jr-labels').hidden = rollActive || !shown;
      roll.hidden = !rollActive;
      $('.jr-roll-toggle').setAttribute('aria-pressed', rollActive);
      if (rollActive) renderRoll();
      for (const opt of filter.options) {
        opt.dataset.label = opt.dataset.label || opt.text;
        opt.text = opt.dataset.label + ' · ' + (opt.value === 'all' ? rows.length : stats[opt.value] ?? details[opt.value]);
      }
    }
    function commit(changes) {
      if (!changes.length) return;
      const entry = {key, index:rollIndex, changes:[]};
      const next = {...marks()};
      for (const [i, patch] of changes) {
        const id = students[i].id;
        next[id] = {...record(i), ...patch};
        if (!hasMinutes(next[id].status) || !next[id].minutes) delete next[id].minutes;
        if (!next[id].grade) delete next[id].grade;
        if (!next[id].debt) delete next[id].debt;
        if (!next[id].status && !next[id].note && !next[id].answers && !next[id].grade && !next[id].debt) delete next[id];
        const before = record(i), after = next[id] || emptyMark();
        const fields = {};
        for (const field of Object.keys(markFields)) {
          if (before[field] !== after[field]) fields[field] = [before[field] ?? null, after[field] ?? null];
        }
        if (Object.keys(fields).length) entry.changes.push([id, fields]);
      }
      if (!entry.changes.length) return;
      if (Object.keys(next).length) {
        group.marks[key] = next;
        if (!group.history[key]) {
          const {title, type, start, end, room, teacher} = lesson;
          group.history[key] = {title, type, start, end, room, teacher: teacher || ''};
        } else if (lesson.teacher && !group.history[key].teacher) {
          group.history[key] = {...group.history[key], teacher:lesson.teacher};
        }
      } else {
        if (group.history[key]) entry.history = group.history[key];
        if (lesson.archived) entry.wasArchived = true;
        delete group.marks[key];
        delete group.history[key];
      }
      temporaryUndo = remember(group, entry) ? null : entry;
      if (temporaryUndo) toast('Это изменение можно отменить только до закрытия страницы журнала.');
      save();
      changes.forEach(([i]) => syncRow(i));
      refresh();
    }
    function bulkChanges(status, scope) {
      return rows.flatMap((_,i) => {
        if (students[i].archivedFrom && date >= students[i].archivedFrom) return [];
        const previous = record(i).status;
        if (previous === status || (previous && scope === 'empty')) return [];
        return [[i, {status, minutes:undefined}]];
      });
    }
    function markAll(status, scope) {
      const changes = bulkChanges(status, scope);
      commit(changes);
      if (rollActive && !rows.some((_,i)=>!record(i).status))moveRoll(rows.length);
      if (changes.length && !temporaryUndo) toast('Отмечено студентов — ' + changes.length);
    }
    const bulkStatus = confirm.querySelector('[name=status]');
    const bulkScope = confirm.querySelector('[name=scope]');
    function updateBulk() {
      const count = bulkChanges(bulkStatus.value, bulkScope.value).length;
      confirm.querySelector('.jr-bulk-count').textContent = count
        ? 'Изменятся отметки у ' + count + ' из ' + rows.length + ' студентов.'
        : 'Нет отметок для изменения.';
      confirm.querySelector('[type=submit]').disabled = !count;
    }
    function openBulk(scope = 'empty') {
      bulkStatus.value = 'present';
      bulkScope.value = scope;
      updateBulk();
      confirm.showModal();
    }
    $('.jr-bulk').onclick = () => openBulk();
    $('.jr-all').onclick = () => {
      markAll('present','empty');

    };
    $('.jr-progress-jump').onclick=()=>$('.jr-jump').click();
    $('.jr-progress-undo').onclick=()=>$('.jr-undo').click();
    bulkScope.onchange = bulkStatus.onchange = updateBulk;
    confirm.querySelector('form').onsubmit = e => {
      e.preventDefault();
      confirm.close();
      markAll(bulkStatus.value, bulkScope.value);
    };
    $('.jr-undo').onclick = () => {
      const last = lastChange();
      if (!last) return;
      const next = {...marks()};
      for (const [id, fields] of last.changes) {
        const mark = {...(next[id] || emptyMark())};
        for (const [field, [before, expected]] of Object.entries(fields)) {
          if ((mark[field] ?? null) !== expected) {
            toast('Отметки уже изменились. Отмена не выполнена.');
            return;
          }
          if (before === null) delete mark[field];
          else mark[field] = before;
        }
        if (mark.status || mark.answers || mark.grade || mark.note || mark.debt) next[id] = mark;
        else delete next[id];
      }
      if (Object.keys(next).length) {
        group.marks[key] = next;
        if (last.history && !group.history[key]) group.history[key] = last.history;
      } else {
        delete group.marks[key];
        delete group.history[key];
      }
      if (temporaryUndo) temporaryUndo = null;
      else group.journalUndo.splice(group.journalUndo.indexOf(last), 1);
      if (rollActive) rollIndex = Math.min(last.index, students.length);
      save();
      rows.forEach((_,i) => syncRow(i));
      refresh();
      if (rollActive) renderRoll(true);
      toast('Изменение отменено');
    };
    page.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
    function renderRoll(focusCard = false) {
      const missing=rows.findIndex((_,i)=>!record(i).status);
      if(rollIndex===rows.length && missing>=0)rollIndex=missing;
      const complete = rollIndex === rows.length;
      const student = students[rollIndex];
      $('.jr-roll-position').textContent = complete ? 'Перекличка' : 'Студент ' + (rollIndex + 1) + ' из ' + rows.length;
      roll.querySelector('[data-roll="-1"]').disabled = rollIndex === 0;
      roll.querySelector('[data-roll="1"]').disabled = complete;
      $('.jr-roll-keys').hidden = complete;
      const focusedButton = rollCard.contains(document.activeElement) && document.activeElement;
      const action = focusedButton && [...focusedButton.attributes].find(attribute => attribute.name.startsWith('data-'));
      if (rollCard.dataset.index !== String(rollIndex)) {
        if (rollCard.dataset.index !== undefined && !document.documentElement.classList.contains('still') && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          rollCard.getAnimations().forEach(a=>a.cancel());
          rollCard.animate([{opacity:.55,transform:'scale(.98)'},{opacity:1,transform:'none'}],{duration:225,easing:'ease-out'});
        }
        rollCard.dataset.index = rollIndex;
        rollCard.innerHTML = complete
          ? '<h2>Перекличка завершена</h2><button class="btn jr-return" type="button">Проверить список</button>'
          : studentCard(student);
      }
      if (!complete) syncRow(rollIndex, rollCard);
      else rollCard.querySelector('.jr-return').onclick=()=>$('.jr-roll-toggle').click();
      if (focusCard) {
        const target = action && !complete && rollCard.querySelector(
          action.value ? `[${action.name}="${action.value}"]` : `[${action.name}]`
        );
        rollCard.tabIndex = -1;
        (target || rollCard).focus({preventScroll:true});
      }
    }
    function moveRoll(index) {
      rollIndex = Math.max(0, Math.min(rows.length, index));
      renderRoll(true);
    }
    $('.jr-roll-toggle').onclick = () => {
      rollActive = !rollActive;
      if (rollActive) {
        const first=rows.findIndex((_,i)=>!record(i).status);
        rollIndex=first<0?rows.length:first;
      }
      refresh();
      if (rollActive) {
        renderRoll(true);
        if(matchMedia('(max-width: 700px)').matches) $('.jr-commands').scrollIntoView({block:'start'});
      }
    };
    $('.jr-jump').onclick = () => {
      const start = rollActive ? rollIndex : jumpIndex;
      const next = Array.from({length:rows.length}, (_,offset) => (start + offset + 1) % rows.length)
        .find(i => !record(i).status);
      if (next === undefined) return;
      if (rollActive) moveRoll(next);
      else {
        jumpIndex = next;
        q.value = '';
        filter.value = 'all';
        refresh();
        rows[next].querySelector('[data-status]').focus({preventScroll:true});
        rows[next].scrollIntoView({block:'center'});
      }
    };
    roll.querySelectorAll('[data-roll]').forEach(button => {
      button.onclick = () => moveRoll(rollIndex + Number(button.dataset.roll));
    });
    function setStatus(i, status, advance = false) {
      const previous = record(i).status;
      if (!advance || previous !== status) {
        const next = !advance && previous === status ? '' : status;
        commit([[i, {status:next, minutes:undefined}]]);
      }
      if (advance) {
        const next=rows.findIndex((_,n)=>n>i&&!record(n).status);
        moveRoll(next<0?rows.length:next);
      }
    }
    function openDetails(i, mark) {
      const form = noteDialog.querySelector('form');
      const fields = form.elements;
      const timing = hasMinutes(mark.status);
      noteDialog.querySelector('h2').textContent = students[i].name;
      noteDialog.querySelector('.jr-minutes').hidden = !timing;
      noteDialog.querySelector('.jr-minutes span').textContent =
        mark.status === 'late' ? 'Опоздание, мин' : 'Ранний уход, мин';
      fields.minutes.disabled = !timing;
      fields.minutes.value = mark.minutes || '';
      fields.grade.value = mark.grade || '';
      fields.debt.value = mark.debt || '';
      fields.note.value = mark.note || '';
      form.onsubmit = event => {
        event.preventDefault();
        const patch = {
          minutes:fields.minutes.valueAsNumber || undefined,
          grade:fields.grade.value,
          debt:fields.debt.value.trim(),
          note:fields.note.value.trim()
        };
        noteDialog.close();
        if (Object.entries(patch).some(([field, value]) => value !== (mark[field] || (field === 'minutes' ? undefined : '')))) {
          commit([[i, patch]]);
        }
      };
      noteDialog.showModal();
    }
    function rowClick(event, index, advance) {
      const button = event.target.closest('button');
      if (!button || button.disabled) return;
      const m = record(index);
      if (button.dataset.status) setStatus(index, button.dataset.status, advance);
      else if (button.dataset.step) commit([[index, {answers:(Number(m.answers)||0) + Number(button.dataset.step)}]]);
      else if (button.hasAttribute('data-note')) openDetails(index, m);
    }
    list.onclick = event => {
      const row = event.target.closest('li');
      if (row) rowClick(event, Number(row.dataset.index), false);
    };
    rollCard.onclick = event => rowClick(event, rollIndex, true);
    roll.onkeydown = event => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      const state = states[Number(event.key) - 1];
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault();
        moveRoll(rollIndex + (event.key === 'ArrowLeft' ? -1 : 1));
      } else if (state && rollIndex < rows.length && !event.repeat) {
        event.preventDefault();
        setStatus(rollIndex, state[0], true);
      }
    };
    q.oninput = filter.onchange = refresh;
    $('.jr-no-match button').onclick = () => { q.value = ''; filter.value = 'all'; refresh(); q.focus(); };
    rows.forEach((_,i)=>syncRow(i));
    refresh();
  };
})();
