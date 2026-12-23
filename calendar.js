(() => {
 'use strict';
 const weekdayNames = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
 const modeNames = {day: 'День', week: 'Неделя', month: 'Месяц'};
 const state = new WeakMap();
 const parse = day => new Date(day.replace(/^(\d{5})-/, '+0$1-') + 'T12:00:00');
 const iso = date => [
  String(date.getFullYear()).padStart(4, '0'),
  String(date.getMonth() + 1).padStart(2, '0'),
  String(date.getDate()).padStart(2, '0'),
 ].join('-');
 const shift = (day, offset) => {
  const d = parse(day);
  d.setDate(d.getDate() + offset);
  return iso(d);
 };
 const firstOfWeek = day => shift(day, -((parse(day).getDay() + 6) % 7));
 const format = (day, options) => parse(day).toLocaleDateString('ru-RU', options);
 const capitalize = text => text[0].toLocaleUpperCase('ru-RU') + text.slice(1);
 const shortDate = day => format(day, {day: 'numeric', month: 'short'}).replace(/\.$/, '');
 const dateLabel = day => capitalize(format(day, {weekday: 'long', day: 'numeric', month: 'long'}));
 const plural = new Intl.PluralRules('ru');
 const pairForms = {one: 'пара', few: 'пары', many: 'пар', other: 'пары'};
 const countLabel = count => count + ' ' + pairForms[plural.select(count)];
 const getRange = day => {
  const first = firstOfWeek(day);
  return Array.from({length: 7}, (_, index) => shift(first, index));
 };
 function moveMonth(day, offset) {
  const d = parse(day);
  const number = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + offset);
  const last = new Date(d);
  last.setMonth(last.getMonth() + 1, 0);
  d.setDate(Math.min(number, last.getDate()));
  return iso(d);
 }
 function periodTitle(day, mode, days) {
  if (mode === 'month') return capitalize(format(day, {month: 'long', year: 'numeric'}).replace(/\s*г\.$/, ''));
  if (mode === 'week') {
   const [first, last] = [days[0], days[6]];
   const start = first.slice(0, 7) === last.slice(0, 7) ? parse(first).getDate() : shortDate(first);
   return start + ' — ' + shortDate(last);
  }
  return dateLabel(day);
 }

 window.renderCalendar = (root, current) => {
  const api = window.api;
  const {esc, icon, group, lessons} = api;
  const mode = state.get(root) || 'day';
  const today = api.date();
  const now = new Date().toTimeString().slice(0, 5);
  const week = getRange(current);
  const g = group();
  const cache = new Map();
  const list = day => {
   if (!cache.has(day)) cache.set(day, lessons(day));
   return cache.get(day);
  };
  const nav = (action, text, cls, attrs = '') =>
   '<button type="button" class="' + cls + '" data-action="' + esc(action) + '" ' + attrs + '>' + text + '</button>';
  const move = offset => mode === 'month' ? moveMonth(current, offset) : shift(current, mode === 'week' ? 7 * offset : offset);
  const valid = day => /^\d{4}-\d\d-\d\d$/.test(day) && day >= '0001-01-01';
  const arrow = (offset, direction, label) => {
   const target = move(offset);
   return nav('day:' + target, icon(direction, 19), 'cal-arrow',
    'aria-label="' + label + '" title="' + label + '"' + (valid(target) ? '' : ' disabled'));
  };
  const dateAttrs = day =>
   'aria-label="' + esc(dateLabel(day) + ', ' + countLabel(list(day).length) + (day === today ? ', сегодня' : '')) + '" ' +
   'aria-pressed="' + (day === current) + '"' + (day === today ? ' aria-current="date"' : '');
  const dateClass = day => (day === current ? ' is-selected' : '') + (day === today ? ' is-today' : '');
  const dateButton = (day, text, cls) => valid(day)
   ? nav('day:' + day, text, cls + dateClass(day), dateAttrs(day))
   : '<div class="' + cls + '" aria-hidden="true"></div>';
  const weekType = api.weekType?.(current) ?? (
   (Math.abs(Math.round((parse(week[0]) - parse('2024-01-01')) / 604800000)) % 2 === Number(Boolean(g.flip))) ? 'odd' : 'even'
  );
  const weekStrip = () => '<div class="cal-weekstrip" aria-label="Дни недели">' + week.map((day, i) =>
   dateButton(day, '<span>' + weekdayNames[i] + '</span><strong>' + parse(day).getDate() + '</strong>' +
    '<span class="cal-dots" aria-hidden="true">' + '<i></i>'.repeat(Math.min(4, list(day).length)) + '</span>', 'cal-weekday')
  ).join('') + '</div>';
  const lesson = (day, item) => {
   const marks = Object.values(g.marks[day + '|' + item.id] || {}).filter(mark => mark.status).length;
   const markLabel = 'Отмечено ' + marks + ' из ' + g.students.length;
   const live = day === today && item.start <= now && now < item.end;
   const action = day === current ? 'journal:' + item.id : 'next:' + day + ':' + item.id;
   const details = [item.type && '<span>' + esc(item.type) + '</span>',
    item.room && '<span>' + icon('map-pin', 14) + 'Ауд. ' + esc(item.room) + '</span>',
    item.teacher && '<span>' + icon('user-round', 14) + esc(item.teacher) + '</span>',
    item.movedFrom && '<span>' + icon('calendar-arrow-down', 14) + 'Перенос с ' + esc(shortDate(item.movedFrom)) + '</span>',
    item.archived && '<span>Архив</span>'].filter(Boolean).join('');
   const label = 'Открыть журнал: ' + item.title + ', ' + item.start + ', ' + markLabel;
   const time = '<span class="cal-time"><strong>' + esc(item.start) + '</strong><span>' + esc(item.end) + '</span></span>';
   return '<div class="cal-lesson">' + nav(action, time + '<span class="cal-lesson-text"><strong>' + esc(item.title) +
    '</strong>' + (details ? '<span class="cal-details">' + details + '</span>' : '') + '</span>' +
    '<span class="cal-lesson-end">' + (live ? '<span class="cal-live">Сейчас</span>' : '') +
    '<span class="cal-marks' + (marks ? ' has-marks' : '') + '" title="' + markLabel + '">' +
    icon('list-checks', 15) + marks + '/' + g.students.length + '</span>' + icon('chevron-right', 17) + '</span>',
    'cal-journal', 'aria-label="' + esc(label) + '"') +
    (day === current && !item.archived ? nav('editlesson:' + item.id, icon('pencil', 17), 'cal-edit',
     'aria-label="' + esc('Изменить пару: ' + item.title) + '" title="Изменить пару"') : '') + '</div>';
  };
  const exceptions = day => (api.dayEvents?.(day) || []).map(event => (
   '<div class="cal-event"><div><strong>' + esc(event.title) + '</strong><small>' + esc(event.start) + '–' + esc(event.end) +
   ' · ' + (event.movedTo ? 'Перенесена на ' + esc(shortDate(event.movedTo)) : 'Отменена') + '</small></div>' +
   nav('reinstate:' + day + ':' + event.id, 'Восстановить', 'cal-restore') + '</div>'
  )).join('');
  const dailyAgenda = () => {
   const entries = list(current);
   return '<section class="cal-agenda" aria-label="Пары выбранного дня">' +
    '<div class="cal-agenda-head"><h3>' + esc(current === today ? 'Сегодня' : dateLabel(current)) + '</h3>' +
    '<small>' + countLabel(entries.length) + '</small></div>' +
    (entries.map(item => lesson(current, item)).join('') ||
     '<div class="cal-empty">' + icon('calendar-off', 22) + '<span>На этот день пар нет</span></div>') +
    exceptions(current) + nav('newlesson:'+current,icon('plus',17)+'Добавить пару на '+esc(shortDate(current)),'cal-new') + '</section>';
  };
  const weeklyAgenda = () => '<div class="cal-week">' + week.map(day => {
   const entries = list(day);
   return '<section class="cal-week-section' + dateClass(day) + '" aria-label="' + esc(dateLabel(day)) + '">' +
    dateButton(day, '<strong>' + esc(dateLabel(day).split(',')[0]) + '</strong><small>' + esc(shortDate(day)) + '</small>', 'cal-week-date') +
    '<div class="cal-week-entries">' + (entries.map(item => lesson(day, item)).join('') ||
     '<p class="cal-no-pairs">Пар нет</p>') + (valid(day)?nav('newlesson:'+day,icon('plus',16)+'Добавить пару','cal-new','aria-label="Добавить пару на '+esc(shortDate(day))+'"'):'') + '</div></section>';
  }).join('') + '</div>';
  const monthGrid = () => {
   const first = current.slice(0, 7) + '-01';
   const weekdays = weekdayNames.map(name => '<span aria-hidden="true">' + name + '</span>').join('');
   const start = firstOfWeek(first);
   const monthEnd = parse(first);
   monthEnd.setMonth(monthEnd.getMonth() + 1, 0);
   const length = Math.ceil(((parse(first).getDay() + 6) % 7 + monthEnd.getDate()) / 7) * 7;
   const cells = Array.from({length}, (_, index) => {
    const day = shift(start, index);
    const entries = list(day);
    return dateButton(day, '<span class="cal-cell-top"><strong>' + parse(day).getDate() + '</strong>' +
     (entries.length ? '<small class="cal-day-count">' + entries.length + '</small>' : '') + '</span>' +
     '<span class="cal-cell-pairs" aria-hidden="true">' + entries.slice(0, 2).map(item =>
      '<span title="' + esc(item.start + ' ' + item.title) + '"><time>' + esc(item.start) + '</time> ' + esc(item.title) + '</span>'
     ).join('') + (entries.length > 2 ? '<small>+' + (entries.length - 2) + ' ещё</small>' : '') + '</span>',
     'cal-day-cell' + (day.slice(0, 7) !== first.slice(0, 7) ? ' is-outside' : ''));
   });
   return '<div class="cal-month" aria-label="Дни месяца"><div class="cal-month-labels">' + weekdays +
    '</div><div class="cal-month-grid">' + cells.join('') + '</div></div>' + dailyAgenda();
  };
  const previous = {day: 'Предыдущий день', week: 'Предыдущая неделя', month: 'Предыдущий месяц'};
  const following = {day: 'Следующий день', week: 'Следующая неделя', month: 'Следующий месяц'};
  const views = {day: () => weekStrip() + dailyAgenda(), week: weeklyAgenda, month: monthGrid};
  const fragment=document.createElement('template');
  fragment.innerHTML = '<section class="cal panel" aria-label="Календарь занятий"><div class="cal-inner">' +
   '<div class="cal-toolbar"><div class="cal-modes" role="group" aria-label="Вид расписания">' +
   Object.entries(modeNames).map(([key, name]) => '<button type="button" data-cal-mode="' + key +
    '" aria-pressed="' + (key === mode) + '">' + name + '</button>').join('') + '</div>' +
   '<div class="cal-actions">' + nav('day:' + today, 'Сегодня', 'btn') +
   nav('newlesson', icon('plus', 18) + 'Добавить пару', 'btn primary') + '</div></div>' +
   '<div class="cal-period"><div class="cal-period-name"><div class="cal-arrows">' +
   arrow(-1, 'chevron-left', previous[mode]) + arrow(1, 'chevron-right', following[mode]) + '</div>' +
   '<h2>' + esc(periodTitle(current, mode, week)) + '</h2></div><div class="cal-period-tools">' +
   nav('pickdate', icon('calendar-days', 17) + '<span>Выбрать дату</span>', 'cal-date-pick') +
   nav('flip', icon('arrow-left-right', 15) + (weekType === 'odd' ? 'Нечётная' : 'Чётная') + ' неделя',
    'cal-parity', 'title="Поменять чётность недель"') + '</div></div>' +
   '<div data-cal-view="' + mode + '">' + views[mode]() + '</div></div></section>';
  const previousModes=root.querySelector('.cal-modes');
  if(previousModes){
   for(const button of previousModes.querySelectorAll('button[data-cal-mode]')){
    button.setAttribute('aria-pressed',String(button.dataset.calMode===mode));
   }
   for(const selector of ['.cal-period','[data-cal-view]']){
    root.querySelector(selector).replaceWith(fragment.content.querySelector(selector));
   }
  }else root.replaceChildren(fragment.content);
  const modes=root.querySelector('.cal-modes');
  window.updateTrack?.(modes,mode);
  window.syncDayTrack();
  if(previousModes)return;
  root.querySelector('.cal-inner').addEventListener('click', event => {
   const trigger = event.target.closest('button[data-action^="day:"]');
   if (!trigger || event.detail !== 0) return;
   const selector = trigger.classList.contains('cal-arrow')
    ? '.cal-arrow[aria-label="' + CSS.escape(trigger.getAttribute('aria-label')) + '"]'
    : '[data-action="' + CSS.escape(trigger.dataset.action) + '"][aria-pressed="true"]';
   queueMicrotask(() => root.querySelector('.cal ' + selector)?.focus({preventScroll: true}));
  });
  root.querySelector('.cal-modes').addEventListener('click', event => {
   const button = event.target.closest('[data-cal-mode]');
   if (!button || button.getAttribute('aria-pressed') === 'true') return;
   state.set(root, button.dataset.calMode);
   window.renderCalendar(root, current);
   root.querySelector('[data-cal-mode="' + button.dataset.calMode + '"]').focus({preventScroll: true});
  });
 };
})();
