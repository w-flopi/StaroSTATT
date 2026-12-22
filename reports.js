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
  const emptyCounts = () => ({ visits: 0, total: 0, missed: 0, excused: 0, late: 0, early: 0 });
  const attended = new Set(['present', 'late', 'early']);
  const compare = new Intl.Collator('ru', { numeric: true }).compare;

  function collect(group) {
    const subjects = new Map(group.lessons.map(item => [String(item.id), item]));
    const users = new Map(group.students.map(item => [String(item.id), item]));
    const entries = [];
    for (const [key, list] of Object.entries(group.marks || {})) {
      const [date, id] = key.split('|');
      const lesson = group.history?.[key] || subjects.get(id) || {};
      for (const [sid, mark] of Object.entries(list || {})) {
        const user = users.get(sid);
        if (!user || !mark) continue;
        const status = Object.hasOwn(states, mark.status) ? mark.status : '';
        const note = String(mark.note || '').trim();
        const debt = String(mark.debt ?? '').trim();
        const grade = /^[2-5]$/.test(mark.grade) ? Number(mark.grade) : null;
        const minutes = (status === 'late' || status === 'early') && Number(mark.minutes) > 0 ? Number(mark.minutes) : null;
        const answers = Number(mark.answers) || 0;
        if (!status && !note && !answers && !debt && !grade) continue;
        entries.push({
          key, date, title: lesson.title || 'Без названия', type: lesson.type || '',
          start: lesson.start || '', sid, name: user.name, status, note, debt, grade, minutes, answers
        });
      }
    }
    return entries.sort((a,b) => compare(a.date,b.date) || compare(a.start,b.start) || compare(a.name,b.name));
  }

  function summarize(students, entries) {
    const rows = new Map(students.map(s => [String(s.id), { ...emptyCounts(), name: s.name, records: [] }]));
    const totals = emptyCounts();
    const lessons = new Set();
    for (const record of entries) {
      const row = rows.get(record.sid);
      row.records.push(record);
      if (!record.status) continue;
      lessons.add(record.key);
      for (const item of [totals,row]) {
        item.total++;
        if (attended.has(record.status)) item.visits++;
        else item.missed++;
        if (record.status === 'excused') item.excused++;
        if (record.status === 'late') item.late++;
        if (record.status === 'early') item.early++;
      }
    }
    return { rows: [...rows.values()], totals, count: lessons.size };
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
    const entries = collect(group);
    const subjects = [...new Set([...group.lessons, ...entries].map(it => it.title).filter(Boolean))].sort(compare);
    const start = entries[0]?.date || window.api.date();
    const end = [entries.at(-1)?.date || '', window.api.date()].sort().pop();
    root.innerHTML = `
      <div class="rp">
        <section class="panel rp-options">
          <div class="rp-title"><h2>Сводка группы</h2><button class="rp-text" type="button" data-rp="reset">Сбросить фильтры</button></div>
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
          <label>Куратор<input type="text" data-rp="curator" autocomplete="off" placeholder="ФИО для отчёта" maxlength="160"></label>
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
    let report;
    const tableHeaders = ['Студент', 'Был на парах', 'Опоздания', 'Ранние уходы', 'Пропуски', 'Из них уваж.', 'Пропущено часов', 'Явка'];
    const values = item => [item.visits, item.late, item.early, item.missed, item.excused, item.missed * 2, rate(percent(item.visits,item.total))];
    const recordsHeaders = ['Дата', 'Время', 'Предмет', 'Тип', 'Студент', 'Отметка', 'Минуты', 'Ответы', 'Оценка', 'Долг', 'Заметка'];
    const hint = 'Учтены только выставленные отметки. Опоздания и ранние уходы входят в явку. Одна пропущенная пара — два академических часа.';
    const scope = () => subject.value || 'Все предметы';
    const period = () => displayDate(from.value) + ' — ' + displayDate(to.value);
    const headline = () => [group.name,scope(),period()].join(' · ');
    const statusText = r => (states[r.status] || 'Без отметки') + (r.minutes ? ' · ' + r.minutes + ' мин' : '');
    const details = row => row.records.slice().reverse().map(r => `
      <li><span>${esc(displayDate(r.date))} ${esc(r.start)}</span><div><b>${esc(r.title)}</b>
      <span>${statusText(r)}${r.answers ? ' · Ответы на паре — ' + r.answers : ''}${r.grade ? ' · Оценка — ' + r.grade : ''}</span>
      ${r.debt ? `<p><b>Долг — ${esc(r.debt)}</b></p>` : ''}
      ${r.note ? `<p>${esc(r.note)}</p>` : ''}</div></li>`).join('');

    function drawTable() {
      const { rows, records } = report;
      if (!records.length) {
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
          const p = percent(row.visits,row.total);
          return `<details data-index="${i}" class="rp-person">
            <summary class="rp-grid" aria-label="${esc(row.name)}. Явка ${rate(p)}. Пропуски — ${row.total ? row.missed : 'нет данных'}. Показать занятия и заметки">
              <strong>${esc(row.name)}</strong>
              <span class="rp-rate" aria-label="Явка ${rate(p)}"><i><i style="width:${p || 0}%"></i></i>${rate(p)}</span>
              <span class="rp-miss"><span>Пропуски </span>${row.total ? row.missed : '—'}</span>
              <span class="rp-hours">${row.total ? row.missed*2 + ' ч' : '—'}</span>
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
            <b>Посещения — ${row.visits} из ${row.total} · Опоздания — ${row.late} · Ранние уходы — ${row.early} · Уважительные пропуски — ${row.excused}</b>
            <ul>${details(row)}</ul>` : '<p>Нет записей за этот период.</p>';
        });
      });
    }

    function buildPaper() {
      if (!report) return;
      const { rows, totals, records } = report;
      const notes = records.filter(it => it.note || it.debt || it.grade || it.answers || (it.status && it.status !== 'present'));
      const cells = (item) => values(item).map(v => `<td>${v}</td>`).join('');
      el('paper').innerHTML = `<h1>Отчёт о посещаемости</h1>
        <p>${esc(headline())}</p>
        ${curator.value.trim() ? `<p>Куратор — ${esc(curator.value.trim())}</p>` : ''}
        <table><thead><tr>${tableHeaders.map(h => '<th>'+h+'</th>').join('')}</tr></thead>
          <tbody>${rows.map(item => `<tr><td>${esc(item.name)}</td>${cells(item)}</tr>`).join('')}
          <tr><th>Итого</th>${cells(totals)}</tr></tbody></table>
        <p>${hint}</p>
        ${!notes.length ? '' : `<h2>Отметки и заметки</h2><table><thead><tr><th>Студент</th><th>Дата и предмет</th><th>Отметка</th><th>Долг и заметка</th></tr></thead>
          <tbody>${notes.map(item => `<tr><td>${esc(item.name)}</td><td>${esc(displayDate(item.date))} ${esc(item.start)}<br>${esc(item.title)}</td><td>${statusText(item)}${item.grade ? '<br>Оценка — ' + item.grade : ''}${item.answers ? '<br>Ответы — ' + item.answers : ''}</td><td>${item.debt ? '<b>Долг — ' + esc(item.debt) + '</b>' : ''}${item.debt && item.note ? '<br>' : ''}${esc(item.note)}</td></tr>`).join('')}</tbody></table>`}`;
    }

    function refresh() {
      const valid = from.value && to.value && from.value <= to.value;
      const records = valid ? entries.filter(it => it.date >= from.value && it.date <= to.value && (!subject.value || it.title === subject.value)) : [];
      el('xlsx').disabled = el('print').disabled = el('csv').disabled = el('order').disabled = !records.length;
      el('reset').disabled = from.value === start && to.value === end && !subject.value;
      if (!valid) {
        report = null;
        el('summary').innerHTML = '<p class="rp-error" role="alert">Укажите обе даты. Дата начала должна быть не позже даты окончания.</p>';
        el('table').innerHTML = '';
        el('paper').innerHTML = '';
        return;
      }
      report = { ...summarize(group.students,records), records };
      const { totals, count } = report;
      const p = percent(totals.visits,totals.total);
      el('summary').innerHTML = `<div class="rp-stats">
        <div class="rp-stat"><div class="rp-ring" style="--attendance:${p||0}%" aria-hidden="true"></div>
          <div><span>Явка группы</span><strong>${rate(p)}</strong></div></div>
        <div class="rp-stat"><div><span>Пар с отметками</span><strong>${count}</strong></div></div>
        <div class="rp-stat"><div><span>Пропущено часов</span><strong>${totals.missed * 2}</strong></div></div>
        </div>`;
      drawTable();
      buildPaper();
    }

    [from,to,subject].forEach(field => field.addEventListener('change', refresh));
    el('reset').onclick = () => { from.value = start; to.value = end; subject.value = ''; refresh(); };
    el('order').onchange = () => { drawTable(); buildPaper(); };
    curator.addEventListener('change', buildPaper);
    el('print').onclick = () => { buildPaper(); window.print(); };
    function exportData() {
      const { rows, records, totals } = report;
      const summary = [
        ['Группа',group.name],['Предмет',scope()],['Период',period()],['Куратор',curator.value.trim()],[],
        tableHeaders, ...rows.map(r => [r.name,...values(r)]), ['Итого',...values(totals)], [hint]
      ];
      const details = [recordsHeaders, ...records.map(it => [
        displayDate(it.date), it.start, it.title, it.type, it.name,
        states[it.status] || 'Без отметки', it.minutes, it.answers, it.grade, it.debt, it.note
      ])];
      return { summary, details };
    }

    const filename = () => 'StaroSTATT-' + from.value + '_' + to.value;
    el('csv').onclick = () => {
      if (!report) return;
      const { summary, details } = exportData();
      downloadCsv([...summary, [], ...details], filename() + '.csv');
    };
    el('xlsx').onclick = () => {
      if (!report) return;
      const xlsx = window.XLSX;
      if (!xlsx) { toast('Экспорт в Excel недоступен. Скачайте CSV.'); return; }
      const { summary, details } = exportData();
      const workbook = xlsx.utils.book_new();
      const overview = xlsx.utils.aoa_to_sheet(summary);
      overview['!cols'] = [30, 18, 12, 16, 11, 14, 18, 10].map(wch => ({ wch }));
      const records = xlsx.utils.aoa_to_sheet(details);
      records['!cols'] = [12, 9, 28, 16, 30, 27, 9, 9, 9, 32, 38].map(wch => ({ wch }));
      xlsx.utils.book_append_sheet(workbook, overview, 'Сводка');
      xlsx.utils.book_append_sheet(workbook, records, 'Записи');
      xlsx.writeFile(workbook, filename() + '.xlsx');
    };
    refresh();
  };
})();
