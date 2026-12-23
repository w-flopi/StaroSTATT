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

  // Preserve row and column coordinates, including blank leading rows.
  function detect(rows) {
    const scores=[];
    for (let i=0;i<rows.length;i++){
      const values=rows[i].map(v=>key(v).replace(/[^a-zа-яё]/gu,''));
      const find=re=>values.findIndex(v=>re.test(v));
      const surname=find(/^(фамилия(студента)?|lastname|surname)$/);
      const first=find(/^(имя|firstname|givenname)$/);
      const middle=find(/^(отчество.*|middlename|patronymic)$/);
      const full=find(/^(фио.*|фамилияимя.*|студент(ы)?|обучающийся|fullname|studentname|students?)$/);
      if(surname>=0&&first>=0)return {cols:[surname,first,middle],start:i+1};
      if(full>=0)return {cols:[full,-1,-1],start:i+1};
      rows[i].forEach((v,c)=>{
        if(isPerson(clean(v)))scores[c]=(scores[c]||0)+(clean(v).includes(' ')?4:1);
      });
    }
    const best=scores.length?scores.indexOf(Math.max(...Array.from(scores,v=>v||0))):0;
    const start=rows.findIndex(row=>isPerson(clean(row[best])));
    return {cols:[best,-1,-1],start:Math.max(0,start)};
  }
  const isPerson=name=>valid(name)&&!/[0-9;<>]/.test(name)&&
    !/^(?:всего|итого|подпись|куратор|староста|список|преподаватель|фио|фамилия|группа|номер|дата|студенты|№)(?:\s|$)/iu.test(name);

  function spreadsheet(form,field,error,submit,collect){
    const picker=form.querySelector('[type=file]'),upload=form.querySelector('.gr-import');
    const config=form.querySelector('.gr-map');
    let original='',rows=[],book,dirty=false;
    field.oninput=()=>{dirty=true;collect()};
    function map(){
      const start=config.querySelector('[data-start]');
      const cols=Array.from(config.querySelectorAll('[data-col]'),sel=>Number(sel.value)).filter(n=>n>=0);
      if(!start.checkValidity()||new Set(cols).size!==cols.length){
        error.textContent='Проверьте номер строки и выберите разные столбцы.';
        submit.disabled=true;return;
      }
      const result=[],skipped=[];
      rows.forEach((row,i)=>{
        if(i<Number(start.value)-1)return;
        const name=clean(cols.map(c=>row[c]||'').join(' '));
        if(!name)return;
        if(!isPerson(name)){skipped.push(i+1);return}
        result.push(name);
      });
      field.value=[original,...result].filter(Boolean).join('\n');
      dirty=false;error.textContent='';
      config.querySelector('.gr-skip').textContent=skipped.length?'Проверьте пропущенные строки — '+skipped.slice(0,12).join(', ')+(skipped.length>12?'…':''):'';
      collect();
      if(!result.length)error.textContent='Нет имён в выбранных столбцах. Измените настройки или вставьте список вручную.';
    }
    function selectSheet(index){
      const sheet=book.Sheets[book.SheetNames[index]];
      const target=config.querySelector('.gr-columns');
      target.replaceChildren();
      form.querySelector('.gr-preview').textContent='';
      form.querySelectorAll('.gr-repeated,.gr-links').forEach(section => section.hidden = true);
      field.value=original;error.textContent='';submit.disabled=true;
      config.querySelector('.gr-skip').textContent='';
      if(!sheet?.['!ref']){error.textContent='Лист пуст. Выберите другой лист.';return}
      const range=XLSX.utils.decode_range(sheet['!ref']);
      if(range.e.r>=10000||range.e.c>=256||sheet['!fullref']){
        error.textContent='Сохраните список отдельно, до 10 000 строк и 256 столбцов.';return
      }
      range.s={r:0,c:0};
      rows=XLSX.utils.sheet_to_json(sheet,{range,header:1,blankrows:true,defval:'',raw:false});
      const {cols,start}=detect(rows);
      const addSelect=(label,selected,optional)=>{
        const wrap=document.createElement('label'),sel=document.createElement('select');
        sel.dataset.col='';wrap.textContent=label;
        if(optional)sel.add(new Option('Не нужен','-1'));
        for(let c=0;c<=range.e.c;c++){
          const example=clean(rows[start-1]?.[c]||rows[start]?.[c]||rows.find(row=>row[c])?.[c]);
          sel.add(new Option(XLSX.utils.encode_col(c)+(example?' · '+example.slice(0,30):''),String(c)));
        }
        sel.value=String(selected);wrap.append(sel);target.append(wrap)
      };
      addSelect('ФИО или фамилия',cols[0],false);
      addSelect('Имя',cols[1],true);addSelect('Отчество',cols[2],true);
      target.insertAdjacentHTML('beforeend','<label>Первая строка с именами<input data-start inputmode="numeric" type="number" min="1" max="'+rows.length+'" value="'+Math.min(start+1,rows.length)+'" required></label>');
      map();
    }
    config.onchange=e=>{
      if(dirty&&!window.confirm('Заново собрать список из таблицы? Ручные исправления в предпросмотре будут потеряны.')){
        e.target.value=e.target.dataset.previous;return
      }
      e.target.dataset.previous=e.target.value;
      if(e.target.matches('[data-sheet]'))selectSheet(+e.target.value);else map()
    };
    config.addEventListener('focusin',e=>{e.target.dataset.previous=e.target.value});
    upload.onclick=()=>picker.click();
    picker.onchange=async()=>{
      const file=picker.files[0];if(!file)return;picker.value='';
      if(!window.XLSX){error.textContent='Excel недоступен. Вставьте список вручную.';return}
      if(file.size>8*1024*1024){error.textContent='Выберите таблицу до 8 МБ.';return}
      if(!config.hidden&&!window.confirm('Заменить текущий предпросмотр другой таблицей?'))return;
      if(config.hidden)original=field.value.trim();
      upload.disabled=submit.disabled=field.disabled=true;
      config.hidden=true;upload.textContent='Читаем таблицу…';
      try{
        book=XLSX.read(await file.arrayBuffer(),{type:'array',sheetRows:10001,cellHTML:false,cellFormula:false});
        const list=config.querySelector('[data-sheet]');
        list.replaceChildren();
        book.SheetNames.forEach((name,i)=>list.add(new Option(name,String(i))));
        const populated=book.SheetNames.findIndex(name=>book.Sheets[name]?.['!ref']);
        const named=book.SheetNames.findIndex(name=>{
          const sheet=book.Sheets[name];
          if(!sheet?.['!ref'])return false;
          const header=XLSX.utils.sheet_to_json(sheet,{header:1,range:'A1:AZ30',raw:false});
          return header.some(row=>row.some(v=>/^(фио|фамилия|fullname|surname)/i.test(clean(v).replace(/[. ]/g,''))));
        });
        const index=Math.max(0,named<0?populated:named);
        list.value=String(index);config.hidden=false;selectSheet(index);
      }catch{
        config.hidden=true;field.value=original;collect();
        error.textContent='Не удалось прочитать файл. Выберите XLSX или XLS без пароля.';
      }finally{
        upload.disabled=field.disabled=false;upload.textContent='Выбрать другой файл';
      }
    };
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
        <details class="gr-archive" hidden>
          <summary></summary>
          <ul class="gr-list"></ul>
        </details>
        <div class="gr-labels"><span>Студент</span><span>Посещаемость</span><span>Ответы</span><span></span></div>
        <ul class="gr-list gr-active"></ul>
      </section>
      <dialog class="gr-dialog" aria-labelledby="gr-caption"></dialog>`;
    const panel = root.querySelector('.gr-panel');
    const find = panel.querySelector('input');
    const list = panel.querySelector('.gr-active');
    const archive = panel.querySelector('.gr-archive');
    const dialog = root.querySelector('.gr-dialog');
    const formatDay = day => day.split('-').reverse().join('.');

    function draw() {
      panel.querySelector('h2').textContent = g.name;
      const text = key(find.value);
      const active = g.students.filter(s => !s.archivedFrom);
      const matches = s => key(s.name).includes(text);
      const students = active.filter(matches);
      const archived = g.students.filter(s => s.archivedFrom && matches(s));
      panel.querySelector('.gr-count').textContent = text ? `В группе найдено ${students.length} из ${active.length}` : `Студентов в группе — ${active.length}`;
      const marks = Object.values(g.marks || {});
      function row(student) {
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
          <button type="button" class="gr-name" data-gr="profile"><span class="gr-initials" aria-hidden="true">${esc(initials(student.name))}</span><span>${esc(student.name)}${student.archivedFrom ? '<br><small>В архиве с ' + esc(formatDay(student.archivedFrom)) + '</small>' : ''}</span></button>
          <div class="gr-rate" title="Был на ${present} из ${total} отмеченных пар">
            <span class="gr-track"><span style="width:${percent}%"></span></span><span>${total ? percent + '%' : '—'}</span>
          </div>
          <div class="gr-answers">${answers}</div>
          <div class="gr-actions">${tool('edit','pencil','Изменить имя — ' + student.name)}${student.archivedFrom ? tool('restore','archive-restore','Вернуть в группу — ' + student.name) : tool('archive','archive','Переместить в архив — ' + student.name)}</div>
        </li>`;
      }
      list.innerHTML = students.map(row).join('') || (archived.length ? '' : `<li class="gr-empty">${icon(text ? 'search' : 'users',30)}<strong>${text ? 'Никого не нашли' : 'Пока нет студентов'}</strong>
        <span>${text ? 'Попробуйте другую часть имени или фамилии.' : 'Добавьте студентов по одному или загрузите список из Excel.'}</span></li>`);
      archive.hidden = !archived.length;
      panel.querySelector('.gr-labels').hidden = !students.length;
      archive.querySelector('summary').textContent = 'Архив группы · ' + archived.length;
      archive.querySelector('ul').innerHTML = archived.map(row).join('');
      if (text || !active.length) archive.open = true;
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
        ${student.archivedFrom ? '<p>В архиве с ' + esc(formatDay(student.archivedFrom)) + '</p>' : ''}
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
      const bulk = action === 'bulk', rename = action === 'rename', archiving = action === 'archive', restoring = action === 'restore';
      const [title, submitText, success] = {
        archive: ['Переместить в архив?', 'В архив', 'Студент в архиве. Все отметки сохранены.'],
        restore: ['Вернуть в группу?', 'Вернуть', 'Студент возвращён в группу'],
        bulk: ['Импорт списка', 'Добавить', 'Список обновлён'],
        new: ['Новый студент', 'Добавить', 'Студент добавлен'],
        edit: ['Изменить имя', 'Сохранить', 'Имя изменено'],
        rename: ['Название группы', 'Сохранить', 'Название изменено']
      }[action];

      dialog.innerHTML = `<form class="gr-form">
        <div class="gr-title"><h2 id="gr-caption">${title}</h2>${tool('close','x','Закрыть')}</div>
        ${archiving ? `<p><b>${esc(student.name)}</b> с этой даты исчезнет из списков новых занятий. Отметки, оценки и заметки сохранятся. Вернуть студента можно в архиве группы.</p>
            <label>Дата выбытия<input type="date" name="departure" value="${window.api.date()}" min="0001-01-01" max="${window.api.date()}" required></label>` :
          restoring ? `<p><b>${esc(student.name)}</b> снова появится в списках группы, в том числе за период с ${esc(formatDay(student.archivedFrom))}. Все записи сохранятся.</p>` :
          bulk ? `<p>Выберите Excel или вставьте по одному имени на строку. Проверьте список перед добавлением.</p>
            <button type="button" class="btn gr-import">${icon('file-up',18)}Выбрать файл Excel</button>
            <input type="file" accept=".xlsx,.xls" hidden>
            <div class="gr-map" hidden><label>Лист Excel<select data-sheet></select></label><div class="gr-columns"></div><small class="gr-skip"></small></div>
            <label>Список студентов<textarea name="value" rows="6" placeholder="Иванова Анна&#10;Петров Алексей"></textarea></label>
            <div class="gr-preview" role="status"></div>
            <details class="gr-repeated" hidden><summary>Посмотреть повторы</summary><p></p>
              <p>Если это тёзки, уточните отчество или добавьте пометку к имени в списке выше. Для каждого отличающегося имени будет создана отдельная карточка.</p>
            </details>
            <details class="gr-compare gr-repeated" hidden>
              <summary>Сравнить с группой</summary><p></p>
            </details>
            <details class="gr-link gr-repeated" hidden>
              <summary>Смена фамилии или исправление ФИО</summary>
              <div class="gr-map">
                <p>Свяжите имена только для одного и того же человека. Карточка и все отметки сохранятся.</p>
                <label>Студент в журнале<select name="oldId"></select></label>
                <label>ФИО из списка<select name="newName"></select></label>
                <button type="button" class="btn" data-link>Связать имена</button>
              </div>
            </details>
            <div class="gr-links" hidden><p></p><button type="button" class="btn" data-unlink>Сбросить связи</button></div>` :
          `<label>${rename ? 'Группа' : 'Фамилия и имя'}<input name="value" maxlength="${rename ? 60 : 120}" required autocomplete="off" placeholder="${rename ? 'ИВТ-21' : 'Иванова Анна'}" autofocus></label>`}
        <div class="gr-error" role="alert"></div>
        <div class="gr-bottom">
          <button type="button" data-gr="close" class="btn" ${archiving || restoring ? 'autofocus' : ''}>Отмена</button>
          <button type="submit" class="btn primary">${submitText}</button>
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

      const links = new Map();
      let linkedSource = '';
      function collect() {
        if (linkedSource !== field.value) {
          if (links.size) error.textContent = 'Список изменился. Проверьте связи имён заново.';
          links.clear();
          linkedSource = field.value;
        }
        const seen = new Set(g.students.map(s => key(s.name)));
        const repeated = [], names = [], lines = field.value.split(/[\r\n]+/).map(line => clean(line.replace(/^\s*\d+[.)\s]+/, ''))).filter(Boolean);
        let invalid = 0;
        for (const name of lines) {
          if (!valid(name)) { invalid++; continue; }
          if (seen.has(key(name))) {repeated.push(name);continue;}
          seen.add(key(name));
          names.push(name);
        }
        const duplicates = lines.length - names.length - invalid;
        const incoming = new Set(lines.map(key));
        const matched = g.students.filter(s => !s.archivedFrom && incoming.has(key(s.name)));
        const inArchive = g.students.filter(s => s.archivedFrom && incoming.has(key(s.name)));
        const missing = g.students.filter(s => !s.archivedFrom && !incoming.has(key(s.name)) && !links.has(s.id));
        const linked = new Set(links.values());
        const add = names.filter(name => !linked.has(name));
        const compare = form.querySelector('.gr-compare');
        compare.hidden = !lines.length || !(add.length || matched.length || inArchive.length || missing.length);
        compare.querySelector('p').textContent = [
          add.length && 'Новые — ' + add.join(', '),
          matched.length && 'Уже в группе — ' + matched.map(s => s.name).join(', '),
          inArchive.length && 'Останутся в архиве — ' + inArchive.map(s => s.name).join(', '),
          missing.length && 'Нет в списке, останутся в группе — ' + missing.map(s => s.name).join(', ')
        ].filter(Boolean).join('. ');
        const linking = form.querySelector('.gr-link');
        linking.hidden = !missing.length || !add.length;
        if (!linking.hidden) {
          const {oldId, newName} = form.elements;
          oldId.replaceChildren(...missing.map(s => new Option(s.name,s.id)));
          newName.replaceChildren(...add.map(name => new Option(name,name)));
          linking.querySelector('[data-link]').onclick = () => {
            links.set(oldId.value, newName.value);
            collect();
          };
        }
        const linkedList = form.querySelector('.gr-links');
        linkedList.hidden = !links.size;
        linkedList.querySelector('p').textContent = 'Обновление ФИО — ' + g.students.filter(s=>links.has(s.id)).map(s=>s.name+' → '+links.get(s.id)).join(' · ');
        linkedList.querySelector('[data-unlink]').onclick = () => {links.clear(); collect()};
        form.querySelector('.gr-preview').textContent = [
          `Будет добавлено — ${add.length}`,
          links.size && `Изменений ФИО — ${links.size}`,
          duplicates && `Повторов пропущено — ${duplicates}`,
          invalid && `Некорректных строк — ${invalid}`
        ].filter(Boolean).join(' · ');
        const repeatedList=form.querySelector('.gr-repeated');
        repeatedList.hidden=!repeated.length;
        repeatedList.querySelector('p').textContent=repeated.join(' · ');
        submit.disabled = (!add.length && !links.size) || invalid > 0;
        submit.textContent=links.size?'Применить':add.length?'Добавить · '+add.length:'Добавить';
        if (invalid) error.textContent = 'Проверьте строки списка. Укажите только имена до 120 символов.';
        return add;
      }
      if (bulk) {
        spreadsheet(form,field,error,submit,collect);
        collect();
      }
      form.onsubmit = event => {
        event.preventDefault();
        if (submit.disabled || !dialog.open) return;
        const name = clean(field?.value);
        if (archiving) {
          student.archivedFrom = form.elements.departure.value;
          archive.open = true;
        } else if (restoring) {
          delete student.archivedFrom;
        } else if (bulk) {
          const names = collect();
          if (submit.disabled) return;
          for (const item of g.students) if (links.has(item.id)) item.name = links.get(item.id);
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
        if (!rename && !archiving) find.value = '';
        dialog.close();
        save();
        draw();
        toast(success);
      };
      dialog.showModal();
      if (field && field.value) field.select();
      if(bulk)dialog.scrollTop=0;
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
