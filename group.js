(() => {
  'use strict';
  const clean = value => String(value ?? '').trim().replace(/\s+/gu, ' ');
  const key = value => clean(value).toLocaleLowerCase('ru');
  const valid = value => value.length <= 120 && /\p{L}/u.test(value) && !/^[=+@-]|[:@/\\]/.test(value);
  const initials = name => clean(name).split(' ').slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase('ru');
  const states = {
    present: 'Был на паре',
    late: 'Опоздание',
    early: 'Ранний уход',
    absent: 'Пропуск',
    excused: 'По уважительной причине'
  };
  const attended = new Set(['present', 'late', 'early']);

  function namesFromSheet(rows) {
    // Accept a single name column or three named columns, in any order.
    let columns, start = 0;
    for (let i = 0; i < Math.min(rows.length, 20); i++) {
      const row = rows[i].map(value => key(value).replace(/[\s._-]/g, ''));
      const column = regex => row.findIndex(value => regex.test(value));
      const full = column(/^(фио(студента|учащегося|обучающегося)?|фамилияимя(отчество)?|студенты?|students?|fullname|studentname)$/);
      const surname = column(/^(фамилия|surname|lastname)$/);
      const first = column(/^(имя|firstname|givenname)$/);
      const middle = column(/^(отчество|patronymic|middlename)$/);
      if (first >= 0 && surname >= 0) columns = [surname, first, middle].filter(index => index >= 0);
      else if (full >= 0) columns = [full];
      if (columns) { start = i + 1; break; }
    }
    if (!columns) {
      // Prefer repeated multiword names over a serial number or group identifier.
      const scores = [];
      rows.forEach(row => row.forEach((value,i) => {
        const name = clean(value);
        if (valid(name) && !/\d/.test(name)) scores[i] = (scores[i] || 0) + (name.includes(' ') ? 3 : 1);
      }));
      if (!scores.length) return [];
      columns = [scores.indexOf(Math.max(...Array.from(scores, value => value || 0)))];
    }
    return rows.slice(start).map(row => clean(columns.map(i => row[i]).join(' '))).filter(valid);
  }

  window.renderGroup = function (root) {
    const {group, save, esc, icon, toast, uid, go} = window.api;
    const g = group();
    const tool = (action, glyph, hint) => `<button type="button" class="gr-tool" data-gr="${action}" title="${esc(hint)}" aria-label="${esc(hint)}">${icon(glyph,17)}</button>`;
    root.innerHTML = `
      <section class="panel gr-panel" aria-label="Состав группы">
        <div class="gr-head">
          <div class="gr-title"><h2></h2>${tool('rename','pencil','Изменить название группы')}</div>
          <div class="gr-add">
            <button type="button" class="btn" data-gr="bulk">${icon('file-up',18)}<span>Импорт списка</span></button>
            <button type="button" class="btn primary" data-gr="new">${icon('plus',18)}<span>Добавить студента</span></button>
          </div>
        </div>
        <div class="gr-filters">
          <label class="gr-search">${icon('search',18)}<input type="search" aria-label="Поиск студента" placeholder="Найти студента" autocomplete="off"></label>
          <span class="gr-count" role="status"></span>
        </div>
        <div class="gr-labels"><span>Студент</span><span>Посещаемость</span><span>Ответы</span><span></span></div>
        <ul class="gr-list"></ul>
      </section>
      <dialog class="gr-dialog" aria-labelledby="gr-caption"></dialog>`;
    const panel = root.querySelector('.gr-panel');
    const find = panel.querySelector('input');
    const list = panel.querySelector('.gr-list');
    const dialog = root.querySelector('.gr-dialog');

    function draw() {
      panel.querySelector('h2').textContent = g.name;
      const text = key(find.value);
      const students = g.students.filter(student => key(student.name).includes(text));
      panel.querySelector('.gr-count').textContent = text ? `Найдено ${students.length} из ${g.students.length}` : `Студентов в группе — ${g.students.length}`;
      const marks = Object.values(g.marks || {});
      list.innerHTML = students.map(student => {
        let total = 0, present = 0, answers = 0;
        for (const lesson of marks) {
          const mark = lesson?.[student.id];
          if (!mark) continue;
          if (Object.hasOwn(states, mark.status)) {
            total++;
            if (attended.has(mark.status)) present++;
          }
          answers += Number(mark.answers) || 0;
        }
        const percent = total ? Math.round(present * 100 / total) : 0;
        return `<li class="gr-row" data-id="${esc(student.id)}">
          <button type="button" class="gr-name" data-gr="profile"><span class="gr-initials" aria-hidden="true">${esc(initials(student.name))}</span><span>${esc(student.name)}</span></button>
          <div class="gr-rate" title="Был на ${present} из ${total} отмеченных пар">
            <span class="gr-track"><span style="width:${percent}%"></span></span><span>${total ? percent + '%' : '—'}</span>
          </div>
          <div class="gr-answers">${answers}</div>
          <div class="gr-actions">${tool('edit','pencil','Изменить имя — ' + student.name)}${tool('delete','trash-2','Удалить — ' + student.name)}</div>
        </li>`;
      }).join('') || `<li class="gr-empty">${icon(text ? 'search' : 'users',30)}<strong>${text ? 'Никого не нашли' : 'Пока нет студентов'}</strong>
        <span>${text ? 'Попробуйте другую часть имени или фамилии.' : 'Добавьте студентов по одному или загрузите список из Excel.'}</span></li>`;
    }

    function showProfile(student) {
      const lessons = new Map(g.lessons.map(lesson => [String(lesson.id), lesson]));
      const records = [];
      for (const [lessonKey, marks] of Object.entries(g.marks || {})) {
        const mark = marks?.[student.id];
        if (!mark) continue;
        const [date, id] = lessonKey.split('|');
        const lesson = g.history?.[lessonKey] || lessons.get(id) || {};
        const status = Object.hasOwn(states, mark.status) ? mark.status : '';
        const grade = /^[2-5]$/.test(mark.grade) ? Number(mark.grade) : null;
        const debt = String(mark.debt ?? '').trim();
        const note = String(mark.note ?? '').trim();
        const answers = Number(mark.answers) || 0;
        const minutes = (status === 'late' || status === 'early') && Number(mark.minutes) > 0 ? Number(mark.minutes) : null;
        if (status || grade || debt || note || answers) records.push({date, id, lesson, status, grade, debt, note, answers, minutes});
      }
      records.sort((a, b) => b.date.localeCompare(a.date) || (b.lesson.start || '').localeCompare(a.lesson.start || ''));
      const marked = records.filter(record => record.status);
      const visits = marked.filter(record => attended.has(record.status)).length;
      const debts = records.filter(record => record.debt);
      const grades = records.filter(record => record.grade);
      const average = grades.length ? (grades.reduce((sum, record) => sum + record.grade, 0) / grades.length).toLocaleString('ru', { maximumFractionDigits: 2 }) : '—';
      const lessonLink = record => {
        const title = record.lesson.title || 'Без названия';
        const date = record.date.split('-').reverse().join('.');
        const url = '#journal/' + record.date + '/' + record.id;
        return `<a href="${esc(url)}" data-date="${esc(record.date)}" data-lesson="${esc(record.id)}">
          <strong>${esc(title)}</strong>${icon('chevron-right',17)}</a>
          <span class="gr-profile-meta">${esc(date)} ${esc(record.lesson.start || '')}${record.lesson.type ? ' · ' + esc(record.lesson.type) : ''}</span>`;
      };
      dialog.classList.add('gr-profile-dialog');
      dialog.innerHTML = `<section class="gr-form gr-profile">
        <div class="gr-title"><h2 id="gr-caption">${esc(student.name)}</h2>${tool('close','x','Закрыть карточку')}</div>
        <dl class="gr-profile-stats">
          <div><dt>Явка</dt><dd>${marked.length ? Math.round(visits * 100 / marked.length) + '%' : '—'}</dd></div>
          <div><dt>Пропуски</dt><dd>${marked.length - visits}</dd></div>
          <div><dt>Ответы</dt><dd>${records.reduce((sum, record) => sum + record.answers, 0)}</dd></div>
          <div><dt>Средняя оценка</dt><dd>${average}</dd></div>
        </dl>
        ${marked.length ? `<p>Посещения — ${visits} из ${marked.length} · Опоздания — ${marked.filter(record => record.status === 'late').length} · Ранние уходы — ${marked.filter(record => record.status === 'early').length}</p>` : ''}
        <section><h3>Долги${debts.length ? ' · ' + debts.length : ''}</h3>
          ${debts.length ? `<ul class="gr-profile-records">${debts.map(record => `<li>${lessonLink(record)}<p class="gr-profile-debt">${esc(record.debt)}</p></li>`).join('')}</ul>` : '<p>Задолженностей нет.</p>'}
        </section>
        <section><h3>История занятий</h3>
          ${records.length ? `<ul class="gr-profile-records">${records.map(record => `<li>${lessonLink(record)}
            <p>${states[record.status] || 'Без отметки'}${record.minutes ? ' · ' + record.minutes + ' мин' : ''}${record.grade ? ' · Оценка ' + record.grade : ''}${record.answers ? ' · Ответы — ' + record.answers : ''}</p>
            ${record.note ? `<p class="gr-profile-note">${esc(record.note)}</p>` : ''}</li>`).join('')}</ul>` : '<p>Записей пока нет.</p>'}
        </section>
      </section>`;
      dialog.querySelector('[data-gr="close"]').onclick = () => dialog.close();
      dialog.showModal();
      dialog.scrollTop = 0;
    }

    function show(action, student) {
      if (action === 'profile') {
        if (student) showProfile(student);
        return;
      }
      dialog.classList.remove('gr-profile-dialog');
      const bulk = action === 'bulk', rename = action === 'rename', remove = action === 'delete';
      const [title, submitText, success] = {
        delete: ['Удалить студента?', 'Удалить', 'Студент удалён'],
        bulk: ['Импорт списка', 'Добавить', 'Список обновлён'],
        new: ['Новый студент', 'Добавить', 'Студент добавлен'],
        edit: ['Изменить имя', 'Сохранить', 'Имя изменено'],
        rename: ['Название группы', 'Сохранить', 'Название изменено']
      }[action];

      dialog.innerHTML = `<form class="gr-form">
        <div class="gr-title"><h2 id="gr-caption">${title}</h2>${tool('close','x','Закрыть')}</div>
        ${remove ? `<p><b>${esc(student.name)}</b> будет удалён из списка группы вместе со всеми отметками и заметками. Восстановить их не получится.</p>` :
          bulk ? `<p>Вставьте имена по одному в строке или выберите таблицу Excel. Список с первого листа можно проверить и исправить перед добавлением.</p>
            <button type="button" class="btn gr-import">${icon('file-up',18)}Выбрать файл Excel</button>
            <input type="file" accept=".xlsx,.xls" hidden>
            <label>Список студентов<textarea name="value" rows="6" placeholder="Иванова Анна&#10;Петров Алексей" autofocus></textarea></label>
            <div class="gr-preview" role="status"></div>` :
          `<label>${rename ? 'Группа' : 'Фамилия и имя'}<input name="value" maxlength="${rename ? 60 : 120}" required autocomplete="off" placeholder="${rename ? 'ИВТ-21' : 'Иванова Анна'}" autofocus></label>`}
        <div class="gr-error" role="alert"></div>
        <div class="gr-bottom">
          <button type="button" data-gr="close" class="btn" ${remove ? 'autofocus' : ''}>Отмена</button>
          <button type="submit" class="btn ${remove ? 'gr-danger' : 'primary'}">${submitText}</button>
        </div></form>`;
      const form = dialog.querySelector('form');
      const field = form.elements.namedItem('value');
      const error = form.querySelector('.gr-error');
      const submit = form.querySelector('[type=submit]');
      if (field) {
        field.value = rename ? g.name : student?.name || '';
        field.addEventListener('input', () => { error.textContent = ''; });
      }
      form.querySelectorAll('[data-gr="close"]').forEach(btn => btn.onclick = () => dialog.close());

      function collect() {
        const seen = new Set(g.students.map(s => key(s.name)));
        const names = [], lines = field.value.split(/[\r\n]+/).map(line => clean(line.replace(/^\s*\d+[.)\s]+/, ''))).filter(Boolean);
        let invalid = 0;
        for (const name of lines) {
          if (!valid(name)) { invalid++; continue; }
          if (seen.has(key(name))) continue;
          seen.add(key(name));
          names.push(name);
        }
        const duplicates = lines.length - names.length - invalid;
        form.querySelector('.gr-preview').textContent = [
          `Будет добавлено — ${names.length}`,
          duplicates && `Повторов пропущено — ${duplicates}`,
          invalid && `Некорректных строк — ${invalid}`
        ].filter(Boolean).join(' · ');
        submit.disabled = !names.length || invalid > 0;
        if (invalid) error.textContent = 'Проверьте строки списка. Укажите только имена до 120 символов.';
        return names;
      }
      if (bulk) {
        const fileInput = form.querySelector('[type=file]');
        const upload = form.querySelector('.gr-import');
        field.oninput = collect;
        collect();
        upload.onclick = () => fileInput.click();
        fileInput.onchange = async () => {
          const file = fileInput.files[0];
          if (!file) return;
          fileInput.value = '';
          if (!window.XLSX) { error.textContent = 'Чтение Excel недоступно. Вставьте список из таблицы вручную.'; return; }
          upload.disabled = submit.disabled = field.disabled = true;
          error.textContent = '';
          try {
            const book = window.XLSX.read(await file.arrayBuffer(), { type: 'array', sheets: 0 });
            const sheet = book.Sheets[book.SheetNames[0]];
            const rows = window.XLSX.utils.sheet_to_json(sheet, {header: 1, blankrows: false, defval: '', raw: false});
            const names = namesFromSheet(rows);
            if (!names.length) throw new Error();
            field.value = [field.value, ...names].filter(Boolean).join('\n');
          } catch {
            error.textContent = 'Не удалось найти имена на первом листе. Проверьте столбец «ФИО» или вставьте список вручную.';
          } finally {
            upload.disabled = field.disabled = false;
            collect();
          }
        };
      }
      form.onsubmit = event => {
        event.preventDefault();
        if (submit.disabled || !dialog.open) return;
        const name = clean(field?.value);
        if (remove) {
          g.students = g.students.filter(item => item.id !== student.id);
          Object.values(g.marks || {}).forEach(lesson => { delete lesson[student.id]; });
        } else if (bulk) {
          const names = collect();
          if (submit.disabled) return;
          names.forEach(value => g.students.push({id: uid(), name: value}));
        } else if (rename) {
          if (!name) { error.textContent = 'Введите название группы.'; return; }
          g.name = name;
        } else {
          if (!valid(name)) { error.textContent = 'Укажите фамилию и имя студента.'; return; }
          if (g.students.some(item => item !== student && key(item.name) === key(name))) {
            error.textContent = 'Такое имя уже есть в списке. Добавьте отчество, чтобы различать студентов.';
            return;
          }
          if (student) student.name = name;
          else g.students.push({id: uid(), name});
        }
        if (!rename && !remove) find.value = '';
        dialog.close();
        save();
        draw();
        toast(success);
      };
      dialog.showModal();
      if (field && field.value) field.select();
    }

    find.oninput = draw;
    dialog.addEventListener('click', event => {
      const link = event.target.closest('a[data-lesson]');
      if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      dialog.close();
      go('journal', link.dataset.date, link.dataset.lesson);
    });
    panel.addEventListener('click', event => {
      const button = event.target.closest('button[data-gr]');
      if (!button) return;
      const id = button.closest('[data-id]')?.dataset.id;
      const student = id === undefined ? null : g.students.find(item => String(item.id) === id);
      show(button.dataset.gr, student);
    });
    draw();
  };
})();
