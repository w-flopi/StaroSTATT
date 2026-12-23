(() => {
  'use strict';

  const states = {
    present: 'Был на паре',
    late: 'Опоздание',
    early: 'Ранний уход',
    absent: 'Пропуск',
    excused: 'По уважительной причине'
  };
  const displayDate = iso => iso.split('-').reverse().join('.');
  const percent = (visits, total) => total ? Math.round(visits * 100 / total) : null;
  const rate = value => value == null ? '—' : value + '%';
  const attended = new Set(['present', 'late', 'early']);
  const compare = new Intl.Collator('ru', { numeric: true }).compare;
  const emptyCounts = () => ({ visits: 0, expected: 0, total: 0, missed: 0, excused: 0, late: 0, early: 0, missedMinutes: 0, unknown: 0 });
  const unmarked = item => item.expected - item.total;
  const academicHours = minutes => Math.round(minutes / 45 * 100) / 100;
  const hours = item => item.unknown ? '—' : academicHours(item.missedMinutes);
  const numberOfMinutes = clock => {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clock)) return NaN;
    return Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3));
  };
  // An incomplete register has no final attendance percentage. A blank is never an absence.
  const attendance = item => !item.total ? '—' : unmarked(item) ? item.visits + '/' + item.total : rate(percent(item.visits, item.total));

  const asDay = iso => new Date(iso + 'T12:00:00');
  const isoDay = d => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v,i) => String(v).padStart(i ? 2 : 4, '0')).join('-');
  function periods(today) {
    const monday = asDay(today);
    monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const monthEnd = asDay(today);
    monthEnd.setMonth(monthEnd.getMonth() + 1, 0);
    const month = Number(today.slice(5, 7)), year = Number(today.slice(0, 4));
    const fall = year - (month === 1 ? 1 : 0);
    return {
      week: [isoDay(monday), isoDay(sunday)],
      month: [today.slice(0, 8) + '01', isoDay(monthEnd)],
      semester: month >= 2 && month <= 8 ? [year + '-02-01', year + '-08-31'] : [fall + '-09-01', (fall + 1) + '-01-31']
    };
  }

  function collect(group, from, to, subject) {
    const { date, lessons } = window.api;
    const today = date(), now = new Date().toTimeString().slice(0,5);
    const templates = new Map(group.lessons.map(l => [String(l.id), l]));
    const classes = new Map();
    const inScope = (day, lesson) => day >= from && day <= to && (!subject || lesson.title === subject);
    // History and marks survive changes to the timetable, including deletion of the series.
    for (const [key, list] of Object.entries(group.marks || {})) {
      if (!Object.keys(list || {}).length) continue;
      const [day, id] = key.split('|');
      const lesson = group.history?.[key] || templates.get(id) || { title: 'Без названия' };
      if (inScope(day, lesson)) classes.set(key, { key, day, id, lesson });
    }
    const last = to < today ? to : today;
    const addScheduled = (day, lesson) => {
      if (!inScope(day, lesson) || day > last || (day === today && (!lesson.end || lesson.end > now))) return;
      const key = day + '|' + lesson.id;
      if (!classes.has(key)) classes.set(key, { key, day, id: lesson.id, lesson });
    };
    // Ask the calendar for actual occurrences, so its parity, holidays and cancellations apply.
    const dated = new Set(group.lessons.filter(l => l.date && l.date >= from && l.date <= last).map(l => l.date));
    const series = group.lessons.filter(l => !l.date && Number.isInteger(l.weekday) && (!subject || subject === l.title));
    if (lessons) {
      for (const l of series) {
        const first = l.seriesStart > from ? l.seriesStart : from;
        const end = l.seriesEnd && l.seriesEnd < last ? l.seriesEnd : last;
        const d = asDay(first);
        d.setDate(d.getDate() + (l.weekday - (d.getDay() + 6) % 7 + 7) % 7);
        const limit = asDay(end);
        // Keep a mistyped year on an old, open-ended series from locking the browser.
        for (; d <= limit; d.setDate(d.getDate() + 7)) {
          dated.add(isoDay(d));
          if (dated.size > 10000) return null;
        }
      }
      for (const day of dated) for (const lesson of lessons(day)) addScheduled(day, lesson);
    } else {
      for (const l of group.lessons) if (l.date && !group.exceptions?.includes(l.date + '|' + l.id)) addScheduled(l.date, l);
    }
    return [...classes.values()].sort((a,b) => compare(a.day,b.day) || compare(a.lesson.start || '', b.lesson.start || ''));
  }

  function summarize(group, classes) {
    const rows = new Map(group.students.map(s => [String(s.id), { ...emptyCounts(), name: s.name, records: [] }]));
    const totals = emptyCounts(), types = new Map(), sessions = [], records = [];
    const today = window.api.date(), now = new Date().toTimeString().slice(0, 5);
    for (const { key, day, id, lesson } of classes) {
      const { title, type = '', start = '', end = '', room = '' } = lesson;
      const duration = numberOfMinutes(end) - numberOfMinutes(start);
      const past = day < today || (day === today && end && end <= now);
      const session = { ...emptyCounts(), key, date: day, id, title, type, start, end, room, duration, past };
      const list = group.marks?.[key] || {};
      if (!types.has(type)) types.set(type, { ...emptyCounts(), type, count: 0 });
      const byType = types.get(type);
      for (const student of group.students) {
        const mark = list[student.id];
        if (!mark && student.archivedFrom && day >= student.archivedFrom) continue;
        const row = rows.get(String(student.id));
        const status = mark && Object.hasOwn(states, mark.status) ? mark.status : '';
        for (const target of [totals, row, session, byType]) {
          target.expected++;
          if (!status) continue;
          target.total++;
          if (attended.has(status)) target.visits++;
          else {
            target.missed++;
            if (duration > 0) target.missedMinutes += duration;
            else target.unknown++;
          }
          if (status === 'excused') target.excused++;
          if (status === 'late') target.late++;
          if (status === 'early') target.early++;
        }
        if (!mark) continue;
        const record = {
          date: day, title, type, start, end, room, name: student.name, status,
          note: String(mark.note || '').trim(), debt: String(mark.debt ?? '').trim(),
          grade: /^[2-5]$/.test(mark.grade) ? Number(mark.grade) : null,
          minutes: (status === 'late' || status === 'early') && Number(mark.minutes) > 0 ? Number(mark.minutes) : null,
          answers: Number(mark.answers) || 0
        };
        records.push(record);
        row.records.push(record);
      }
      if (!session.expected) continue;
      sessions.push(session);
      byType.count++;
    }
    return {
      rows: [...rows.values()].filter(r => r.expected), totals, sessions, records,
      types: [...types.values()].filter(t => t.count),
      gaps: sessions.filter(s => s.past && unmarked(s))
    };
  }

  function downloadCsv(data, filename) {
    const cell = val => {
      let text = String(val ?? '');
      if (/^\s*[=+@-]|^[\t\r\n]/.test(text)) text = "'" + text;
      return '"' + text.replaceAll('"', '""') + '"';
    };
    const csv = data.map(row => row.map(cell).join(';')).join('\r\n');
    const blob = new Blob(['\uFEFF',csv], { type: 'text/csv;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = filename;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 30000);
  }

  window.renderReports = function renderReports(root) {
    const { esc, icon, toast } = window.api;
    const group = window.api.group();
    const subjects = [...new Set([...group.lessons, ...Object.values(group.history || {})].map(it => it.title).filter(Boolean))].sort(compare);
    const today = window.api.date(), ranges = periods(today);
    const dates = Object.keys(group.marks || {}).map(key => key.split('|')[0]);
    const first = [today, ...dates, ...group.lessons.map(l => l.date || l.seriesStart || ranges.semester[0])].sort()[0];
    const last = [today, ...dates].sort().at(-1);
    const prefs = group.reportFilters || {};
    const start = ranges[prefs.range]?.[0] || prefs.from || first;
    const end = ranges[prefs.range]?.[1] || prefs.to || last;
    const extras = { debt: 'Задолженности', answers: 'Ответы', grade: 'Оценки', note: 'Личные заметки' };
    root.innerHTML = `
      <div class="rp">
        <section class="panel rp-options">
          <div class="rp-title"><h2>Сводка группы</h2><button class="rp-text" type="button" data-rp="reset">Сбросить фильтры</button></div>
          <div class="rp-periods" role="group" aria-label="Текущий период">
            <button type="button" class="rp-text" data-rp="week">Неделя</button>
            <button type="button" class="rp-text" data-rp="month">Месяц</button>
            <button type="button" class="rp-text" data-rp="semester" title="Сентябрь–январь или февраль–август">Семестр</button>
          </div>
          <div class="rp-fields">
            <label>Начало периода<input type="date" data-rp="from" value="${esc(start)}" required></label>
            <label>Конец периода<input type="date" data-rp="to" value="${esc(end)}" required></label>
            <label>Предмет<select data-rp="subject">
              <option value="">Все предметы</option>
              ${subjects.map(title => `<option value="${esc(title)}">${esc(title)}</option>`).join('')}
            </select></label>
          </div>
          <div class="rp-summary" data-rp="summary" aria-live="polite"></div>
        </section>
        <section class="panel rp-table">
          <div class="rp-title rp-pad">
            <h2>По студентам</h2>
            <select aria-label="Сортировка студентов" data-rp="order">
              <option value="name">По алфавиту</option>
              <option value="low">Сначала низкая явка</option>
              <option value="missed">Больше пропусков</option>
            </select>
          </div>
          <div data-rp="table"></div>
        </section>
        <section class="panel rp-export">
          <div class="rp-title rp-wide"><h2>Экспорт отчёта</h2></div>
          <label>Получатель<select data-rp="audience" autocomplete="off">
            <option value="curator">Куратор · сводка</option>
            <option value="leader">Староста · подробный</option>
          </select></label>
          <label>Куратор<input type="text" data-rp="curator" autocomplete="off" placeholder="ФИО для отчёта" maxlength="160"></label>
          <label>Адрес занятий<input type="text" data-rp="address" autocomplete="off" placeholder="Необязательно" maxlength="200"></label>
          <label class="rp-wide">Закрытые модули<input type="text" data-rp="modules" autocomplete="off" placeholder="Впишите для этой выгрузки" maxlength="500"></label>
          <div class="rp-wide rp-checks" role="group" aria-label="Включить в выгрузку">
            <label><input type="checkbox" autocomplete="off" data-rp="people">ФИО и отметки</label>
            ${Object.entries(extras).map(([field, label]) => `<label><input type="checkbox" autocomplete="off" data-rp="${field}">${label}</label>`).join('')}
          </div>
          <div class="rp-wide" role="status" data-rp="disclosure"></div>
          <details class="rp-wide" data-rp="preview">
            <summary class="rp-text">Предпросмотр отчёта</summary>
            <div class="rp-preview" role="region" aria-label="Содержимое выгрузки" tabindex="0" data-rp="preview-body"></div>
          </details>
          <div class="rp-export-buttons">
            <button type="button" class="btn primary" data-rp="xlsx">${icon('download',17)}Скачать XLSX</button>
            <button type="button" class="btn" data-rp="csv">${icon('download',17)}Скачать CSV</button>
            <button type="button" class="btn" data-rp="print">${icon('printer',17)}Печать / PDF</button>
          </div>
        </section>
        <div class="rp-print" data-rp="paper"></div>
      </div>`;
    const el = key => root.querySelector('[data-rp="' + key + '"]');
    const from = el('from'), to = el('to'), subject = el('subject'), curator = el('curator');
    const address = el('address'), audience = el('audience'), order = el('order');
    if (subjects.includes(prefs.subject)) subject.value = prefs.subject;
    if (['low', 'missed'].includes(prefs.order)) order.value = prefs.order;
    curator.value = String(prefs.curator || '').slice(0,160);
    address.value = String(prefs.address || '').slice(0,200);
    let report, range = Object.hasOwn(ranges, prefs.range) ? prefs.range : '';
    const hint = 'При неполных данных явка показана как число посещений из выставленных отметок. Опоздания и ранний уход считаются посещением. Пропуски включают уважительные. Часы рассчитаны по длительности пары, 1 акад. ч = 45 минут.';
    const scope = () => subject.value || 'Все предметы';
    const period = () => displayDate(from.value) + ' — ' + displayDate(to.value);
    const statusText = r => (states[r.status] || 'Без отметки') + (r.minutes ? ' · ' + r.minutes + ' мин' : '');
    const details = row => row.records.slice().reverse().map(r => `
      <li><span>${esc(displayDate(r.date))} ${esc(r.start)}</span><div><b>${esc(r.title)}</b>
      <span>${statusText(r)}${r.answers ? ' · Ответы на паре — ' + r.answers : ''}${r.grade ? ' · Оценка — ' + r.grade : ''}</span>
      ${r.debt ? `<p><b>Долг — ${esc(r.debt)}</b></p>` : ''}
      ${r.note ? `<p>${esc(r.note)}</p>` : ''}</div></li>`).join('');

    function drawTable() {
      const { rows, sessions } = report;
      if (!sessions.length) {
        el('table').innerHTML = '<div class="rp-empty">Пока нет записей. Выберите другой период или отметьте студентов в журнале.</div>';
        return;
      }
      const sort = el('order').value;
      rows.sort((a,b) => {
        if (sort === 'low') {
          const diff = (a.total ? a.visits/a.total : 2) - (b.total ? b.visits/b.total : 2);
          if (diff) return diff;
        }
        if (sort === 'missed' && a.missed !== b.missed) return b.missed - a.missed;
        return compare(a.name,b.name);
      });
      el('table').innerHTML = `
        <div class="rp-grid rp-head" aria-hidden="true"><span>Студент</span><span>Явка</span><span>Пропуски</span><span>Часы</span></div>
        ${rows.map((row,i) => {
          const p = unmarked(row) ? null : percent(row.visits, row.total);
          return `<details data-index="${i}" class="rp-person">
            <summary class="rp-grid" aria-label="${esc(row.name)}. Явка ${attendance(row)}. Без отметки — ${unmarked(row)}. Пропуски — ${row.total ? row.missed : 'нет данных'}. Показать занятия и заметки">
              <strong>${esc(row.name)}${unmarked(row) ? `<br><small>Без отметки — ${unmarked(row)}</small>` : ''}</strong>
              <span class="rp-rate" aria-label="Явка ${attendance(row)}">${p == null ? '' : `<i><i style="width:${p}%"></i></i>`}${attendance(row)}</span>
              <span class="rp-miss"><span>Пропуски </span>${row.total ? row.missed : '—'}</span>
              <span class="rp-hours">${row.total && !row.unknown ? hours(row) + ' ч' : '—'}</span>
              ${icon('chevron-down',17)}
            </summary>
            <div class="rp-details"></div>
          </details>`;
        }).join('')}
        <p class="rp-caption">${hint}</p>`;
      el('table').querySelectorAll('details').forEach(section => {
        section.addEventListener('toggle', () => {
          const box = section.querySelector('.rp-details');
          if (!section.open || box.childElementCount) return;
          const row = rows[section.dataset.index];
          box.innerHTML = row.records.length ? `
            <b>Без отметки — ${unmarked(row)} · Посещения — ${row.visits} из ${row.total} · Опоздания — ${row.late} · Ранние уходы — ${row.early} · Уважительные пропуски — ${row.excused}</b>
            <ul>${details(row)}</ul>` : '<p>Нет выставленных отметок за этот период.</p>';
        });
      });
    }

    const time = r => [r.start, r.end].filter(Boolean).join('–');
    const periodHeaders = ['Отметки', 'Без отметки', 'Были', 'Пропуски', 'Из них уваж.', 'Пропущено акад. ч', 'Явка'];
    const values = r => [r.total, unmarked(r), r.visits, r.missed, r.excused, hours(r), attendance(r)];
    // All formats, including preview and browser printing, consume the same allow-listed cells.
    const metadata = () => [
        ['Отчёт', audience.value === 'curator' ? 'Куратору' : 'Старосте'],
        ['Группа', group.name], ['Предмет', scope()], ['Период', period()],
        ['Куратор', curator.value.trim()], ['Адрес', address.value.trim()], ['Закрытые модули', el('modules').value.trim()]
      ].filter(([,value]) => value);
    const metaHTML = meta => meta.map(([label, value]) => `<p>${label} — ${esc(value)}</p>`).join('');
    function exportData() {
      const { totals, rows, sessions, types, records } = report;
      const tables = [
        { name: 'Сводка', headers: ['Вид занятия', 'Пар', ...periodHeaders],
          rows: [...types.map(t => [t.type || 'Без типа', t.count, ...values(t)]), ['Итого', sessions.length, ...values(totals)]] },
        { name: 'Занятия', headers: ['Дата', 'Время', 'Предмет', 'Тип', 'Аудитория', 'Акад. ч', 'Отметки', 'Без отметки', 'Пропуски', 'Из них уваж.'],
          rows: sessions.map(s => [displayDate(s.date), time(s), s.title, s.type, s.room, s.duration > 0 ? academicHours(s.duration) : '—', s.total, unmarked(s), s.missed, s.excused]) }
      ];
      if (el('people').checked) {
        const fields = Object.keys(extras).filter(field => el(field).checked);
        tables.push({ name: 'Студенты', headers: ['Студент', ...periodHeaders, 'Опоздания', 'Ранний уход'],
          rows: rows.map(r => [r.name, ...values(r), r.late, r.early]) });
        tables.push({ name: 'Записи', headers: ['Студент', 'Дата', 'Время', 'Предмет', 'Тип', 'Аудитория', 'Отметка', 'Минуты', ...fields.map(f => extras[f])],
          rows: records.filter(r => r.status || fields.some(f => r[f])).map(r => [
            r.name, displayDate(r.date), time(r), r.title, r.type, r.room, states[r.status] || 'Без отметки', r.minutes, ...fields.map(f => r[f])
          ]) });
      }
      return { meta: metadata(), tables };
    }

    function buildPaper() {
      const preview = el('preview-body'), paper = el('paper');
      const personal = el('people').checked;
      for (const field of Object.keys(extras)) {
        el(field).disabled = !personal;
        if (!personal) el(field).checked = false;
      }
      el('disclosure').textContent = personal ? 'В файл войдут ФИО, отметки и выбранные поля.' : 'Только сводка и занятия. Данные отдельных студентов скрыты.';
      if (!report?.sessions.length) {
        paper.innerHTML = '';
        preview.textContent = 'Нет данных для выгрузки.';
        return;
      }
      const { meta, tables } = exportData();
      const cells = (row, tag) => row.map(v => '<' + tag + '>' + esc(v ?? '') + '</' + tag + '>').join('');
      const content = `<h1>Отчёт о посещаемости</h1>
        <div class="rp-meta">${metaHTML(meta)}</div>
        <p>${hint}</p>
        ${tables.map(t => `<h2>${t.name}</h2><table><thead><tr>${cells(t.headers, 'th')}</tr></thead>
          <tbody>${t.rows.map(row => '<tr>' + cells(row, 'td') + '</tr>').join('')}</tbody></table>`).join('')}`;
      paper.innerHTML = content;
      preview.innerHTML = el('preview').open ? content : '';
    }

    function remember() {
      const valid = report && from.value && to.value && from.value <= to.value;
      const filters = { ...group.reportFilters, subject: subject.value, order: order.value, curator: curator.value.trim(), address: address.value.trim() };
      if (valid) {
        const automatic = from.value === first && to.value === last;
        Object.assign(filters, { range, from: automatic ? '' : from.value, to: automatic ? '' : to.value });
      }
      group.reportFilters = filters;
      window.api.save?.();
    }

    function refresh() {
      const valid = from.value && to.value && from.value <= to.value;
      const classes = valid ? collect(group, from.value, to.value, subject.value) : null;
      report = classes && summarize(group, classes);
      el('xlsx').disabled = el('print').disabled = el('csv').disabled = order.disabled = !report?.sessions.length;
      el('reset').disabled = from.value === first && to.value === last && !subject.value && order.value === 'name' && !range;
      for (const key of Object.keys(ranges)) el(key).setAttribute('aria-pressed', String(range === key));
      if (!report) {
        el('summary').innerHTML = '<p class="rp-error" role="alert">' + (valid ? 'Слишком много повторяющихся занятий. Уточните даты отчёта.' : 'Укажите обе даты. Дата начала должна быть не позже даты окончания.') + '</p>';
        el('table').innerHTML = '';
        buildPaper();
        return;
      }
      const { totals, gaps } = report;
      const p = totals.expected ? Math.floor(totals.total * 100 / totals.expected) : null;
      el('summary').innerHTML = `<div class="rp-stats">
        <div class="rp-stat"><div class="rp-ring" style="--attendance:${p||0}%" aria-hidden="true"></div>
          <div><span>Полнота журнала</span><strong>${rate(p)}</strong></div></div>
        <div class="rp-stat"><div><span>Без отметки</span><strong>${unmarked(totals)}</strong></div></div>
        <div class="rp-stat"><div><span>Пропущено акад. ч</span><strong>${hours(totals)}</strong></div></div>
        </div>
        <p class="rp-caption">Отмечено ${totals.total} из ${totals.expected} · Пар — ${report.sessions.length}<br>
        ${unmarked(totals) ? 'Были по отметкам — ' + totals.visits : 'Явка группы — ' + attendance(totals)} · Пропуски — ${totals.missed} · Из них уважительных — ${totals.excused}
        ${totals.unknown ? '<br>Для части пропусков неизвестна длительность пары.' : ''}</p>
        ${gaps.length ? `<details><summary class="rp-text">Прошедшие пары с пробелами — ${gaps.length} · Пустых — ${gaps.filter(s => !s.total).length}</summary>
          <div class="rp-gaps">${gaps.map(s => `<a href="#journal/${esc(s.date)}/${encodeURIComponent(s.id)}">${esc(displayDate(s.date))} · ${esc(time(s))} · ${esc(s.title)} · Отмечено ${s.total} из ${s.expected}</a>`).join('')}</div>
        </details>` : ''}`;
      drawTable();
      buildPaper();
    }

    for (const key of Object.keys(ranges)) el(key).onclick = () => {
      range = key;
      [from.value, to.value] = ranges[key];
      refresh();
      remember();
    };
    [from, to, subject].forEach(field => field.addEventListener('change', () => {
      if (field !== subject) range = '';
      refresh();
      remember();
    }));
    el('reset').onclick = () => {
      from.value = first; to.value = last; range = ''; subject.value = ''; order.value = 'name';
      refresh();
      remember();
    };
    order.onchange = () => { drawTable(); buildPaper(); remember(); };
    audience.onchange = () => {
      el('people').checked = audience.value === 'leader';
      for (const key of Object.keys(extras)) el(key).checked = false;
      buildPaper();
    };
    for (const field of [curator, address, el('modules')]) {
      field.addEventListener('input', () => {
        const html = metaHTML(metadata());
        root.querySelectorAll('.rp-meta').forEach(node => { node.innerHTML = html; });
      });
      if (field !== el('modules')) field.addEventListener('change', remember);
    }
    for (const field of ['people', ...Object.keys(extras)]) el(field).onchange = buildPaper;
    el('preview').ontoggle = () => {
      if (report?.sessions.length) el('preview-body').innerHTML = el('preview').open ? el('paper').innerHTML : '';
    };
    el('print').onclick = () => { if (report?.sessions.length) { buildPaper(); window.print(); } };
    const filename = () => 'StaroSTATT-' + audience.value + '-' + from.value + '_' + to.value;
    el('csv').onclick = () => {
      if (!report?.sessions.length) return;
      const { meta, tables } = exportData();
      const body = tables.flatMap(t => [[], [t.name], t.headers, ...t.rows]);
      downloadCsv([...meta, [hint], ...body], filename() + '.csv');
    };
    el('xlsx').onclick = () => {
      if (!report?.sessions.length) return;
      const xlsx = window.XLSX;
      if (!xlsx) { toast('Экспорт в Excel недоступен. Скачайте CSV.'); return; }
      const { meta, tables } = exportData();
      const workbook = xlsx.utils.book_new();
      tables.forEach((t, i) => {
        const data = i ? [] : [...meta, [hint], []];
        const sheet = xlsx.utils.aoa_to_sheet([...data, t.headers, ...t.rows]);
        sheet['!cols'] = t.headers.map(h => ({ wch: /Студент|Предмет|Задолженности|Личные заметки|Отметка/.test(h) ? 32 : Math.max(14, h.length + 3) }));
        xlsx.utils.book_append_sheet(workbook, sheet, t.name);
      });
      xlsx.writeFile(workbook, filename() + '.xlsx');
    };
    refresh();
  };
})();
