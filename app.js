(()=>{
'use strict';
const $=s=>document.querySelector(s), root=$('#content'), modal=$('#modal');
const uid=()=>crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2);
const esc=s=>String(s??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const icon=(name,size=20)=>{
 const key=name.split('-').map(x=>x[0].toUpperCase()+x.slice(1)).join('');
 const svg=lucide.createElement(lucide.icons[key]||lucide.icons.Circle);
 svg.setAttribute('width',size);svg.setAttribute('height',size);svg.setAttribute('stroke-width','1.85');svg.setAttribute('aria-hidden','true');
 return svg.outerHTML;
};
const pageMap={home:['Обзор','house'],journal:['Журнал','notebook-tabs'],schedule:['Расписание','calendar-range'],group:['Группа','contact-round'],tasks:['Дедлайны','list-checks'],reports:['Отчёты','chart-pie'],notes:['Заметки','notebook-pen'],settings:['Настройки','sliders-horizontal'],help:['Помощь','circle-help']};
const names=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
const fmt=(d,options={day:'numeric',month:'long'})=>dt(d).toLocaleDateString('ru-RU',options);
const cap=s=>s[0].toUpperCase()+s.slice(1);
const dt=d=>d?new Date(d+'T12:00:00'):new Date();
const iso=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const date=()=>iso(dt()), shift=(d,n)=>{let v=dt(d);v.setDate(v.getDate()+n);return iso(v)};
const weekday=d=>(dt(d).getDay()+6)%7, monday=d=>shift(d,-weekday(d));
const parity=d=>Math.abs(Math.round((dt(monday(d))-dt('2024-01-01'))/604800000))%2?'even':'odd';
const num=(n,a,b,c)=>n+' '+(n%100>=11&&n%100<=14?c:n%10===1?a:n%10>1&&n%10<5?b:c);
const taskCount=n=>num(n,'дедлайн','дедлайна','дедлайнов');
const pretty=d=>d===date()?'Сегодня':d===shift(date(),1)?'Завтра':d===shift(date(),-1)?'Вчера':fmt(d);
function empty(name){return {id:uid(),name,students:[],lessons:[],history:{},marks:{},tasks:[],notes:[],exceptions:[],flip:false}}
let data=null,localFailure=false,unreadable=false;
const localKey='starostatt.private.local.v1';
function openLocal(){
 const g=empty('Моя группа');
 data={groups:[g],active:g.id,name:'Гость',motion:true,contrast:false,seen:''};
 try{
  const raw=localStorage.getItem(localKey);
  if(raw){const stored=JSON.parse(raw);if(!validate(stored))throw Error();data=stored}
 }catch{localFailure=unreadable=true}
 if(location.hash==='#login')render();else route();
 let seen=false;
 try{seen=localStorage.getItem(localKey+'.welcome')==='yes'}catch{}
 if(!seen||location.hash==='#login')welcome();
}
function welcome(){
 show('Добро пожаловать','<div class="intro"><img src="assets/icon.svg?v=graphite6" width="70" height="70" alt=""><h2>Добро пожаловать<br>в StaroSTATT</h2><p>Ведите расписание и отмечайте посещаемость без регистрации. Данные останутся только в этом браузере.</p>'+action('close','Продолжить локально','btn primary full')+action('login','Войти в аккаунт','btn full')+action('register','Создать аккаунт','link')+'</div>');
 modal.querySelector('.primary').focus();
}
modal.addEventListener('close',()=>{
 if(modal.open)return;
 releaseSlots();
 if(modal.querySelector('.intro,#credentials')){
  if(!account.user)try{localStorage.setItem(localKey+'.welcome','yes')}catch{}
  modal.replaceChildren()
 }
});

const group=()=>data.groups.find(g=>g.id===data.active);
const weekType=d=>group().flip?(parity(d)==='odd'?'even':'odd'):parity(d);
const lessons=d=>{
 const g=group(),out=g.lessons.filter(l=>l.date?l.date===d&&!g.exceptions.includes(d+'|'+l.id):(!l.seriesStart||l.seriesStart<=d)&&(!l.seriesEnd||l.seriesEnd>=d)&&!(l.breakStart&&l.breakStart<=d&&d<=l.breakEnd)&&l.weekday===weekday(d)&&(l.parity==='all'||l.parity===weekType(d))&&!g.exceptions.includes(d+'|'+l.id));
 for(const [key,h] of Object.entries(g.history)){
  const [day,id]=key.split('|');if(day!==d||!Object.keys(g.marks[key]||{}).length)continue;
  const pos=out.findIndex(l=>l.id===id);
  if(pos===-1)out.push({...h,id,archived:true});else out[pos]={...out[pos],...h,id};
 }
 return out.sort((a,b)=>a.start.localeCompare(b.start))
};
let page='home',current=date(),lessonId,filter='open',timer;
const openTasks=()=>group().tasks.filter(t=>!t.done).sort((a,b)=>a.due.localeCompare(b.due));
const urgent=()=>openTasks().filter(t=>t.due<=shift(date(),1));
function toast(message){$('#toast').textContent=message;$('#toast').classList.add('visible');clearTimeout(timer);timer=setTimeout(()=>$('#toast').classList.remove('visible'),4600)}
function save(){
 if(!data)return;
 if(account.user)account.save(data);
 else try{
  if(unreadable)throw Error();
  localStorage.setItem(localKey,JSON.stringify(data));localFailure=false
 }catch{localFailure=true;toast('Данные только в памяти. Скачайте копию в настройках.')}
 shell()
}
const dayEvents=d=>Object.entries(group().changes||{}).filter(([k])=>k.startsWith(d+"|")).map(([,v])=>v);
window.api={weekType,dayEvents,group,lessons,date,save,uid,go,esc,icon,toast};
const action=(a,txt,cls='btn',attrs='')=>'<button type="button" class="'+cls+'" data-action="'+esc(a)+'" '+attrs+'>'+txt+'</button>';
const ib=(a,i,title,cls='ib',size=19)=>action(a,icon(i,size),cls,'title="'+esc(title)+'" aria-label="'+esc(title)+'"');
const nav=p=>action('go:'+p,icon(pageMap[p][1],21)+'<span>'+pageMap[p][0]+'</span>'+(p==='tasks'&&openTasks().length?'<small>'+openTasks().length+'</small>':''),'navitem'+(page===p?' active':''),'aria-label="'+pageMap[p][0]+'" title="'+pageMap[p][0]+'" '+(page===p?'aria-current="page"':''));
const logo='<b class="brand-tile"><img src="assets/icon.svg?v=graphite6" alt="" width="36" height="36"></b><em class="brand-name">StaroSTATT</em>';
function shell(){
 const g=group();
 document.documentElement.classList.toggle('contrast',data.contrast);
 document.documentElement.classList.toggle('still',!data.motion);
 window.setSnow(data.snow!==false && !!data.motion && !data.contrast);
 const rail=$('#rail');
 if(!rail.querySelector('nav')){
  rail.innerHTML='<div class="rail-top">'+action('go:home',logo,'logo')+ib('closemenu','x','Закрыть меню','ib mobile')+'</div><nav aria-label="Разделы">'+Object.keys(pageMap).map(nav).join('')+'</nav><div class="local"></div>';
 }
 const track=rail.querySelector('nav');
 rail.querySelector('.group-choose')?.remove();
 track.insertAdjacentHTML('beforebegin',action('switch',icon('graduation-cap',24)+'<span><b>'+esc(g.name)+'</b><small>'+num(g.students.filter(s=>!s.archivedFrom||s.archivedFrom>date()).length,'студент','студента','студентов')+'</small></span>'+icon(data.groups.length>1?'chevrons-up-down':'chevron-right',16),'group-choose','aria-label="Моя группа, '+esc(g.name)+'"'));
 for(const item of track.querySelectorAll('button')){
  const active=item.dataset.action==='go:'+page;
  item.classList.toggle('active',active);
  if(active)item.setAttribute('aria-current','page');else item.removeAttribute('aria-current');
 }
 const tasksButton=track.querySelector('[data-action="go:tasks"]');
 tasksButton.querySelector('small')?.remove();
 const count=openTasks().length;
 if(count)tasksButton.insertAdjacentHTML('beforeend','<small>'+count+'</small>');
 rail.querySelector('.local').innerHTML=(account.user?icon('cloud',16)+account.status():icon('hard-drive',16)+(localFailure?'Только в памяти':'На этом устройстве'));
 window.updateTrack?.(track,page,true);
 const modes=$('.cal-modes');
 if(modes)window.updateTrack?.(modes,modes.querySelector('[aria-pressed=true]')?.dataset.calMode);
 const dockPages=['home','schedule','journal','group'];
 if(window.renderDock){
  const items=dockPages.map(key=>({action:'go:'+key,label:pageMap[key][0],svg:icon(pageMap[key][1],21)}));
  items.push({action:'menu',label:'Ещё',svg:icon('menu',21)});
  renderDock(items,dockPages.includes(page)?dockPages.indexOf(page):4,!!data.motion)
 }else  $('#dock').innerHTML=['home','schedule','journal','group'].map(nav).join('')+action('menu',icon('menu',21)+'<span>Ещё</span>','navitem');
 $('#top').innerHTML=ib('menu','menu','Открыть меню','ib mobile')+'<img class="phone-logo" width="30" height="30" src="assets/icon.svg?v=graphite6" alt="StaroSTATT"><h1>'+pageMap[page][0]+'</h1>'+(page==='home'?'<span class="top-date">'+cap(fmt(date(),{weekday:'long',day:'numeric',month:'long'}))+'</span>':'')+'<div class="tools">'+action('search',icon('search',18)+'<span>Поиск</span><kbd>'+(/Mac/.test(navigator.platform)?'⌘':'Ctrl')+' K</kbd>','search','aria-label="Поиск"')+
 ib('bell','bell','Уведомления','ib bell'+(urgent().length&&data.seen!==signal()?' unread':''),21)+
 action('profile',portrait(data.avatar)+'<span><b>'+esc(data.name)+'</b><small>'+ (account.user?esc(g.name):localFailure?'Только в памяти':'Локально')+'</small></span>'+icon('chevron-down',16),'profile','aria-label="Профиль"')+'</div>';
}
const signal=()=>group().id+date()+urgent().map(t=>t.id).join();
const motion=()=>data.motion&&!matchMedia('(prefers-reduced-motion: reduce)').matches&&window.gsap;
function go(p,d=date(),id){
 if(!Object.hasOwn(pageMap,p))return;
 $('#toast').classList.remove('visible');const stay=p===page; if(window.gsap)gsap.killTweensOf(root); root.style.removeProperty('opacity');root.style.removeProperty('transform');
 page=p;current=d||date();lessonId=id;
 if(!stay)filter='open';
 closeMenu();modal.close();
 const target='#'+p+(p==='schedule'||p==='journal'?'/'+current+(id?'/'+id:''):'');
 if(location.hash!==target)history.pushState(null,'',target);
 render(!stay);if(!stay){window.scrollTo(0,0);root.focus({preventScroll:true})}
}
function route(){if(!data||$('#credentials')?.inert)return;
 const [p,d,id]=location.hash.slice(1).split('/');
 page=Object.hasOwn(pageMap,p)?p:'home';current=/^\d{4}-\d\d-\d\d$/.test(d)&&iso(dt(d))===d?d:date();lessonId=id;
 modal.close();closeMenu();render(true)
}
window.onpopstate=route;
$('.skip').onclick=e=>{e.preventDefault();root.focus()};

function render(animate=false){
 if(window.gsap)gsap.killTweensOf([root,...root.querySelectorAll('*')]);
 root.style.removeProperty('opacity');root.style.removeProperty('transform');
 shell();document.title=pageMap[page][0]+' · StaroSTATT';
 window.releaseTrack?.(root.querySelector('.cal-modes'));
 root.innerHTML='';root.dataset.page=page;
 const pages={home,schedule,tasks,notes,help,settings,journal:window.renderJournal,reports:window.renderReports,group:window.renderGroup};
 pages[page](root,current,lessonId);
 window.syncDayTrack();
 if(animate&&motion()){
 const tl=gsap.timeline({defaults:{ease:'power3.out',clearProps:'transform,opacity'}});
 if(page==='home'){
  tl.from('.welcome-copy>*',{y:13,opacity:0,stagger:.055,duration:.52}).from('.dashboard>.panel',{opacity:0,y:14,duration:.5,stagger:.055},.12);
  if($('.bar span'))gsap.from('.bar span',{scaleY:.1,duration:.6,stagger:.045,ease:'power2.out',clearProps:'transform'});
 }else tl.from(root,{opacity:0,y:6,duration:.27})
 }
}
const head=(title,end='')=>'<div class="section-title"><h2>'+title+'</h2>'+end+'</div>';
const blank=(i,t,button='')=>'<div class="blank">'+icon(i,30)+'<span>'+t+'</span>'+button+'</div>';
const link=(p,title)=>action('go:'+p,title+icon('arrow-right',16),'link');
// The banner follows the actual timetable, independently of the day being browsed.
function nextClass(){
 const now=new Date().toTimeString().slice(0,5), today=date();
 const dates=new Set(group().lessons.filter(l=>l.date&&l.date>=today).map(l=>l.date));
 for(let i=0;i<15+7*group().exceptions.length;i++)dates.add(shift(today,i));
 for(const day of [...dates].sort()){
  const l=lessons(day).find(v=>!v.archived&&(day!==today||v.end>now));
  if(l)return {day,l,live:day===today&&l.start<=now};
 }
 return null;
}
function rosterSize(day,id){
 const g=group(), entries=g.marks[day+'|'+id]||{};
 return g.students.filter(s=>!s.archivedFrom||day<s.archivedFrom||entries[s.id]).length;
}
function banner(){
 const next=nextClass(),g=group();
 if(!g.students.length&&!next)return '<div class="eyebrow">'+icon('users',18)+esc(g.name)+'</div><h2>Настройте группу</h2><p>Введите имена студентов или загрузите список из Excel.</p>'+action('go:group','Добавить студентов','btn primary')+' '+action('newlesson','Добавить пару','btn');
 if(!next)return '<div class="eyebrow">'+icon('calendar-days',17)+esc(g.name)+'</div><h2>В расписании пока пусто</h2><p>Добавьте занятие, чтобы открыть журнал.</p>'+action('newlesson','Добавить пару'+icon('plus',18),'btn primary');
 const {l,day,live}=next;
 const when=live?'Идёт сейчас':day===date()?'Сегодня':day===shift(date(),1)?'Завтра':fmt(day,{weekday:'short',day:'numeric',month:'long'});
 const marked=Object.values(g.marks[day+'|'+l.id]||{}).filter(m=>m.status).length;
 return '<div class="eyebrow"><i></i>'+(live?when:'Ближайшая пара · '+when)+'</div><h2>'+esc(l.title)+'</h2><p><span>'+icon('clock-3',16)+esc(l.start)+'–'+esc(l.end)+'</span>'+(l.room?'<span>'+icon('map-pin',16)+'Ауд. '+esc(l.room)+'</span>':'')+'<span>'+icon('book-open',16)+esc(l.type)+'</span></p><div class="banner-actions">'+action('next:'+day+':'+l.id,'Открыть журнал'+icon('arrow-up-right',19),'btn primary')+(marked?'<small>Отмечено '+marked+' из '+rosterSize(day,l.id)+'</small>':'')+'</div>';
}
function home(){
 root.innerHTML='<section class="welcome"><div class="welcome-copy">'+banner()+'</div></section>'+
 '<div class="dashboard"><section class="panel agenda"></section><section class="panel deadlines">'+head('Дедлайны',ib('newtask','plus','Добавить дедлайн','ib add'))+'<div class="pending"></div>'+link('tasks','Все дедлайны')+'</section>'+
 '<section class="panel stats">'+head('Посещаемость',link('reports','К отчётам'))+stats()+'</section>'+
 '<section class="panel quick-notes">'+head('Заметки',ib('newnote','plus','Добавить заметку','ib add'))+noteRows(true)+link('notes','Все заметки')+'</section></div>';
 agenda();pending();
}
function stats(){
 const g=group();let present=0,count=0;
 const vals=Array.from({length:7},(_,i)=>{
 const d=shift(date(),i-6);let p=0,n=0;
 for(const [k,v] of Object.entries(g.marks))if(k.startsWith(d+'|'))for(const m of Object.values(v)){
 if(m.status){n++;if(['present','late','early'].includes(m.status))p++}
 }
 present+=p;count+=n;return {d,v:n?Math.round(p*100/n):null}
 });
 return '<div class="stat-body"><div><strong>'+(count?Math.round(present*100/count)+'%':'—')+'</strong><p>По отметкам за 7 дней</p></div><div class="bars">'+vals.map(({d,v})=>action('journalday:'+d,'<span style="height:'+(v===null?4:Math.max(3,v*.72))+'px"></span>'+names[weekday(d)],'bar','title="'+fmt(d)+' · '+(v===null?'Нет отметок':v+'%')+'"')).join('')+'</div></div>'
}
function agenda(){
 const el=$('.agenda');
 const month=cap(fmt(current,{month:'long'}))+(current.slice(0,4)!==date().slice(0,4)?' '+current.slice(0,4):'');
 el.innerHTML=head('Расписание','<div class="week-nav">'+ib('week:-7','chevron-left','Прошлая неделя')+action('pickdate',month,'month')+ib('week:7','chevron-right','Следующая неделя')+'</div>')+
 '<div class="week">'+names.map((n,i)=>{
 const day=shift(monday(current),i);
 return action('day:'+day,n+'<b>'+dt(day).getDate()+'</b><span class="day-dots" aria-hidden="true">'+('<i></i>'.repeat(Math.min(5,lessons(day).length)))+'</span>','weekday'+(day===current?' chosen':'')+(day===date()?' now':''),'aria-label="'+fmt(day)+', '+num(lessons(day).length,'пара','пары','пар')+'" aria-pressed="'+(day===current)+'"')
 }).join('')+'</div>'+lessonRows()+(page==='home'?link('schedule','Всё расписание'):'');
 window.syncDayTrack();
}
function lessonRows(){
 const list=lessons(current),time=new Date().toTimeString().slice(0,5);
 if(!list.length)return blank('coffee','На этот день пар нет',action('newlesson',icon('plus',17)+'Добавить пару','btn'));
 return '<div class="lessons">'+list.map(l=>{
 const live=current===date()&&l.start<=time&&time<l.end;
 const [i,c]=/математ|алгебр|анализ/i.test(l.title)?['calculator','sage']:/программ|информ|разработ/i.test(l.title)?['code-xml','blue']:/язык|англ/i.test(l.title)?['languages','orange']:/физик|хими/i.test(l.title)?['atom','green']:['book-open','sage'];
 const marks=Object.values(group().marks[current+'|'+l.id]||{}).filter(m=>m.status).length;
 return '<div class="lesson">'+action('journal:'+l.id,'<span class="time"><b>'+l.start+'</b><small>'+l.end+'</small></span><span class="subject-icon '+c+'">'+icon(i,23)+'</span><span class="lesson-info"><b>'+esc(l.title)+'</b><small>'+esc(l.type)+(l.room?' · Ауд. '+esc(l.room):'')+(l.archived?' · Архив':'')+'</small></span>'+(live?'<em class="live">Сейчас</em>':marks?'<em class="marked">'+marks+'/'+rosterSize(current,l.id)+'</em>':'')+icon('chevron-right',17),'lesson-link','title="Открыть журнал"')+(page==='schedule'&&!l.archived?ib('editlesson:'+l.id,'pencil','Изменить пару'):'')+'</div>'
 }).join('')+'</div>';
}
function schedule(){renderCalendar(root,current)}
function taskRows(items,mode='list'){
 return items.map(t=>'<div class="task-row'+(t.done?' done':'')+'">'+
 ib('check:'+t.id,'check',t.done?'Вернуть задачу':'Завершить задачу','tick',14)+action('task:'+t.id,'<b>'+esc(t.title)+'</b><small><span class="'+(t.due<=date()?'red':t.due===shift(date(),1)?'amber':'')+'">'+icon('calendar',14)+(t.due<date()&&!t.done?'Просрочено · ':'')+pretty(t.due)+'</span>'+(t.subject?'<i>·</i>'+esc(t.subject):'')+'</small>'+(mode==='list'&&t.details?'<span class="details">'+esc(t.details)+'</span>':''),'task-text')+(mode==='list'?ib('task:'+t.id,'pencil','Изменить дедлайн'):'')+'</div>').join('')
}
function pending(){
 $('.pending').innerHTML=taskRows(openTasks().slice(0,4),'mini')||blank('party-popper','Все задачи выполнены')
}
function tasks(){
 const list=filter==='open'?openTasks():group().tasks.filter(t=>t.done);
 root.innerHTML='<section class="panel pad task-list">'+head('<span class="tabs">'+action('filter:open','Активные '+openTasks().length,filter==='open'?'selected':'')+action('filter:done','Готовые',filter==='done'?'selected':'')+'</span>',action('newtask',icon('plus',17)+'Добавить','btn primary'))+(taskRows(list)||blank('check-check',filter==='open'?'Нет активных дедлайнов':'Пока нет выполненных задач'))+'</section>'
}
function noteRows(mini){
 const list=group().notes.slice().sort((a,b)=>Number(b.pinned)-Number(a.pinned));
 if(!list.length)return blank('sticky-note','Пока нет заметок');
 return '<div class="note-rows">'+list.slice(0,mini?2:undefined).map(n=>action('note:'+n.id,'<b>'+(n.pinned?icon('pin',15):'')+esc(n.title)+'</b><span>'+esc(n.text)+'</span>','note-row')).join('')+'</div>'
}
function notes(){root.innerHTML='<section class="panel pad all-notes">'+head('Заметки группы',action('newnote',icon('plus',18)+'Добавить','btn primary'))+noteRows(false)+'</section>'}
function help(){
 root.innerHTML='<section class="panel pad help">'+head('Как пользоваться StaroSTATT')+[
 ['Как начать со своей группой?','В разделе «Группа» добавьте студентов списком или из Excel. Затем добавьте пары в расписание.'],
 ['Как загрузить студентов из Excel?','В разделе «Группа» выберите «Импорт списка». Укажите лист, первую строку с именами и столбец ФИО или отдельные столбцы фамилии, имени и отчества. Проверьте повторы. Для полных тёзок укажите отличительный признак вручную.'],
 ['Как задать расписание?','Выберите день в расписании и нажмите «Добавить пару». Можно создать разовую пару или повторять её еженедельно, по чётным либо нечётным неделям. Нажмите на тип недели под списком, если в вашем вузе другая чётность.'],
 ['Как отмечать посещаемость?','Откройте нужную пару. Поставьте отметки студентам по одному или всем сразу и исправьте исключения. Изменения сохраняются автоматически. В отчёты попадут только выставленные отметки.'],
 ['Как передать отчёт куратору?','В отчётах выберите период и предмет. Скачайте таблицу Excel или CSV или выберите сохранение в PDF в окне печати.'],
 ['Где хранятся данные?','Без входа журнал доступен всем, кто пользуется этим профилем браузера. Очистка данных сайта удалит его. В аккаунте изменения отправляются в облако. Проверяйте статус сохранения перед выходом. В настройках можно скачать файл со всеми данными. Храните его в безопасном месте. '],
 ['Как быстро найти нужное?','Нажмите на лупу или сочетание Ctrl + K (на Mac — ⌘ K). Поиск работает по разделам, студентам, заметкам, дедлайнам и расписанию.']
 ].map(([q,a])=>'<details><summary>'+q+'</summary><p>'+a+'</p></details>').join('')+'<p class="fine">StaroSTATT</p></section>'
}
function settings(){
 const drafts=account.drafts();
 root.innerHTML=drafts.map((d,i)=>'<section class="panel pad settings"><h2>Несинхронизированная копия</h2><p>'+esc(new Date(d.savedAt).toLocaleString('ru'))+' · '+esc(d.data.groups.map(g=>g.name).join(', '))+'</p><p>Открыт облачный журнал. Скачайте черновик, затем выберите его в «Восстановить», если хотите заменить облачную версию.</p>'+action('draft:'+i,'Скачать черновик')+action('dismissdraft:'+i,'Удалить черновик')+'</section>').join('')+'<section class="panel pad settings">'+head('Профиль и интерфейс')+
 '<div class="pref"><span>'+esc(account.user?.email||'Локальный журнал')+'</span>'+action('profile','Мой профиль','btn primary')+'</div><div class="pref"><span>Имя старосты</span>'+action('rename',esc(data.name)+icon('pencil',16))+'</div>'+
 [['motion','Анимации интерфейса'],['snow','Снег и сугробы'],['contrast','Увеличенный контраст']].map(([key,title])=>'<label class="pref">'+title+'<input type="checkbox" data-pref="'+key+'" '+((key==='snow'?data.snow!==false:data[key])?'checked':'')+'></label>').join('')+
 '<div class="pref"><span>Текущая группа</span>'+action('switch',esc(group().name)+icon(data.groups.length>1?'chevrons-up-down':'chevron-right',16))+'</div></section>'+
 '<section class="panel pad settings">'+head('Резервная копия')+'<p>Копия содержит открытые данные группы. Храните её в безопасном месте. Скачайте копию перед очисткой данных или сменой устройства.</p><div class="row">'+action('backup',icon('download',17)+'Скачать копию','btn primary')+action('restore',icon('upload',17)+'Восстановить')+'<input hidden type="file" id="backup-file" accept=".json"></div></section>'
}
function releaseSlots(){
 const grid=modal.querySelector('.slots');
 if(!grid)return;
 grid.slotObserver?.disconnect();
 window.releaseTrack?.(grid);
}
function show(title,body,submit,button='Сохранить',extra=''){
 releaseSlots();
 closeMenu();
 const lessonForm=body.includes('class="slots"');
 modal.innerHTML='<div class="section-title"><h2 id="modal-heading">'+title+'</h2>'+ib('close','x','Закрыть')+'</div>'+(submit?'<form>'+(lessonForm?'<div class="lesson-fields">':'')+body+'<span class="error" role="alert"></span>'+(lessonForm?'</div>':'')+'<footer>'+extra+action('close','Отмена')+'<button class="btn primary">'+button+'</button></footer></form>':body);
 if(submit)modal.querySelector('form').onsubmit=e=>{
 e.preventDefault();const obj=Object.fromEntries(new FormData(e.target));for(const k in obj)obj[k]=obj[k].trim();
 const err=submit(obj);if(err){const warning=modal.querySelector('.error');warning.textContent=err;warning.scrollIntoView({block:'nearest'});return}
 modal.close()
 };
 if(!modal.open)modal.showModal();
 if(!(modal.querySelector('.slots')&&matchMedia('(max-width:700px)').matches))modal.querySelector('input:not([type=checkbox]),textarea')?.focus();
 if(motion())gsap.fromTo(modal,{opacity:0,y:9,scale:.98},{opacity:1,y:0,scale:1,duration:.22,clearProps:'transform,opacity',overwrite:true});
}
modal.onclick=e=>{if(e.target===modal&&!$('#credentials')?.inert){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
const input=(title,name,value='',type='text',attrs='required maxlength="90"')=>'<label>'+title+'<input '+attrs+' type="'+type+'" name="'+name+'" value="'+esc(value)+'"></label>';
const select=(title,name,values,selected)=>'<label>'+title+'<select name="'+name+'">'+Object.entries(values).map(([v,s])=>'<option value="'+esc(v)+'" '+(selected===v?'selected':'')+'>'+esc(s)+'</option>').join('')+'</select></label>';
const area=(title,name,value='')=>'<label>'+title+'<textarea name="'+name+'" maxlength="3000" rows="4">'+esc(value)+'</textarea></label>';
const delBtn=(type,id)=>id?ib(type+':'+id,'trash-2','Удалить','ib danger'):'';
function confirmChange(what,explain,fn,button='Удалить'){show(what,'<p>'+explain+'</p>',()=>{fn();save();render()},button)}
function task(id){
 const list=group().tasks,t=list.find(t=>t.id===id);
 show(t?'Дедлайн':'Новый дедлайн',input('Задача','title',t?.title)+input('Предмет или категория','subject',t?.subject,'text','maxlength="60"')+input('Срок сдачи','due',t?.due||date(),'date','required min="0001-01-01" max="9999-12-31"')+area('Подробности','details',t?.details),o=>{
 if(!o.title)return 'Введите название задачи';
 if(t)Object.assign(t,o);else{list.push({...o,done:false,id:uid()});filter='open'}
 save();render();toast('Дедлайн сохранён')
 },'Сохранить',delBtn('deltask',id))
}
function note(id){
 const list=group().notes,n=list.find(n=>n.id===id);
 show(n?'Заметка':'Новая заметка',input('Заголовок','title',n?.title)+area('Текст','text',n?.text)+'<label class="inline"><input name="pinned" type="checkbox" '+(n?.pinned?'checked':'')+'>Закрепить сверху</label>',o=>{
 if(!o.title)return 'Введите заголовок';
 o.pinned=!!o.pinned;
 if(n)Object.assign(n,o);else list.unshift({...o,id:uid()});save();render();toast('Заметка сохранена')
 },'Сохранить',delBtn('delnote',id))
}
const badges={'book-open':'Книга','orbit':'Орбита','drafting-compass':'Циркуль','telescope':'Телескоп','landmark':'Университет','graduation-cap':'Выпускник'};
function portrait(v){
 const initials=esc(data.name.trim().split(/\s+/).slice(0,2).map(w=>w.charAt(0)).join('').toUpperCase());
 const picture=typeof v==='string'&&/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(v);
 return '<span class="monogram" aria-hidden="true">'+(picture?'<img alt="" src="'+v+'">':Object.hasOwn(badges,v)?icon(v,24):initials)+'</span>'
}
function profile(){
 const user=account.user;
 if(!user){
  show('Локальный профиль','<div class="person">'+portrait(data.avatar)+'<b>'+esc(data.name)+'</b></div><div class="row">'+action('avatar','Изменить аватар')+action('rename','Изменить имя')+'</div><p>'+(localFailure?'Не удалось сохранить данные. Скачайте копию перед выходом.':'Журнал хранится в этом браузере. При входе откроется отдельный журнал аккаунта. Локальные данные не отправятся в облако.')+'</p>'+action('backup','Скачать копию','btn full')+action('login','Войти в аккаунт','btn primary full')+action('register','Создать аккаунт','btn full'));return
 }
 show('Мой профиль','<div class="person">'+portrait(data.avatar)+'<div><b>'+esc(data.name)+'</b><br>'+esc(user.email)+'<br>'+esc(group().name)+'</div></div><div class="row">'+action('avatar','Изменить аватар')+action('rename','Изменить имя')+'</div><p>'+account.status()+'</p>'+
 (user.error?action('sync','Повторить сохранение','btn full'):'')+action('backup','Скачать резервную копию','btn full')+action('logout','Выйти из аккаунта','btn full'));
}
function editAvatar(){
 let selected=data.avatar||'',version=0;
 show('Аватар','<div id="preview">'+portrait(selected)+'</div><div id="choices">'+Object.entries({'':'Инициалы',...badges}).map(([v,label])=>'<button type="button" aria-label="'+label+'" title="'+label+'" data-choice="'+v+'">'+portrait(v)+'</button>').join('')+'</div><label>Своё фото (JPEG, PNG, WebP до 5 МБ)<input type="file" accept="image/jpeg,image/png,image/webp" id="photo"></label><p class="fine">Фото будет обрезано до квадрата по центру.</p>',()=>{data.avatar=selected;save()});
 const preview=$('#preview'),photo=$('#photo'),err=modal.querySelector('.error'),btn=modal.querySelector('.primary');
 function choose(v){
  version++;selected=v;preview.innerHTML=portrait(v);btn.disabled=false;err.textContent='';
  modal.querySelectorAll('[data-choice]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.choice===v)))
 }
 choose(selected);
 $('#choices').onclick=e=>{const b=e.target.closest('button');if(b){photo.value='';choose(b.dataset.choice)}};
 photo.onchange=async()=>{
  const file=photo.files[0];if(!file)return;
  const token=++version,url=URL.createObjectURL(file);btn.disabled=true;
  try{
   if(file.size>5242880||!['image/jpeg','image/webp','image/png'].includes(file.type))throw Error();
   const img=new Image();img.src=url;await img.decode();
   if(version!==token)return;
   const canvas=document.createElement('canvas'),side=Math.min(img.width,img.height);
   canvas.width=canvas.height=192;
   const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,192,192);
   ctx.drawImage(img,(img.width-side)/2,(img.height-side)/2,side,side,0,0,192,192);
   choose(canvas.toDataURL('image/jpeg',.84))
  }catch{if(token===version)err.textContent='Выберите другое фото до 5 МБ или один из значков.'}
  finally{URL.revokeObjectURL(url)}
 }
}
function credentials(mode){
 const signup=mode==='register',reset=mode==='reset';
 const title=reset?'Сброс пароля':signup?'Регистрация':'Вход в кабинет';
 show(title,'<form id="credentials">'+(signup?input('Имя и фамилия','name','','text','autocomplete="name" required maxlength="32"')+input('Учебная группа','groupName','','text','required maxlength="45" placeholder="Например, ИВТ-21"'):'')+
 input('Электронная почта','email','','email','required autocomplete="username"')+
 (reset?'':input(signup?'Пароль · минимум 8 символов':'Пароль','password','','password','required autocomplete="'+(signup?'new':'current')+'-password" minlength="'+(signup?'8':'6')+'" maxlength="256"')+
 (signup?input('Повторите пароль','repeat','','password','required autocomplete="new-password"'):'<div hidden id="recover">'+input('Прежний пароль для расшифровки журнала','old','','password','autocomplete="off"')+'</div>'))+
 '<p class="fine">'+(reset?'На почту придёт ссылка для сброса. Для расшифровки прежнего журнала понадобится старый пароль или резервная копия.':'Пароль шифрует журнал. При обновлении страницы потребуется повторный вход.')+'</p>'+
 '<span class="error" role="alert"></span><button class="btn primary">'+(reset?'Получить ссылку':signup?'Создать аккаунт':'Войти')+'</button>'+
 action(signup||reset?'login':'register',signup||reset?'Вернуться ко входу':'Создать аккаунт','link')+
 (!signup&&!reset?action('reset','Забыли пароль?','link'):'')+'</form>');
 const form=$('#credentials'),error=form.querySelector('.error');
 if(signup)window.signupMotion(form);
 form.onsubmit=async e=>{
  e.preventDefault();
  const values=Object.fromEntries(new FormData(form));
  if(signup&&(!values.groupName.trim()||!values.name.trim()||values.password!==values.repeat)){error.textContent='Укажите имя, группу и проверьте совпадение паролей.';return}
  error.textContent='';form.inert=true;modal.querySelector('[data-action=close]').disabled=true;
  const btn=form.querySelector('.primary'),label=btn.textContent;btn.textContent='Подключение…';
  try{
   const workspace=await account.login({...values,name:values.name?.trim(),mode,empty,validate,notify:toast});
   if(reset){credentials("login");toast('Если адрес зарегистрирован, проверьте почту.');return}
   data=workspace;form.reset();modal.close();modal.replaceChildren();filter='open';go('home');if(account.drafts().length)go('settings');
  }catch(err){
   error.textContent=account.message(err);
   if(err.code==='unlock'&&$('#recover'))$('#recover').hidden=false;
  }finally{form.inert=false;if(form.isConnected)modal.querySelector('[data-action=close]').disabled=false;btn.textContent=label}
 }
}
modal.addEventListener('cancel',e=>{if($('#credentials')?.inert)e.preventDefault()});
async function signOut(accept=false){
 if(account.user?.busy){toast('Завершается синхронизация. Повторите выход через несколько секунд.');return}
 if(account.user?.dirty&&!accept){
  show('Есть несохранённые данные','<p>Перед выходом скачайте копию. При выходе изменения вне облака будут потеряны.</p>'+action('backup','Скачать копию','btn full')+action('discard','Выйти без сохранения','btn danger full'));return;
 }
 try{
  await account.logout();data=null;modal.close();modal.replaceChildren();root.replaceChildren();location.replace(location.href.split('#')[0]+'#login');location.reload();
 }catch(e){toast(account.message(e))}
}
function reschedule(id){
 const g=group(),l=g.lessons.find(x=>x.id===id),source=current,key=source+'|'+id;
 if(!l)return;
 if(Object.keys(g.marks[key]||{}).length){show('В журнале есть отметки','<p>Чтобы случайно не потерять отметки, перенос и отмена доступны только для незаполненных занятий.</p>'+action('journal:'+id,'Открыть журнал','btn primary full'));return}
 show('Перенос занятия',input('Новая дата','day',shift(source,1),'date','required min="0001-01-01" max="9999-12-31"')+
 '<div class="pair">'+input('Начало','start',l.start,'time')+input('Конец','end',l.end,'time')+'</div>'+input('Аудитория','room',l.room,'text','maxlength="30"'),o=>{
  if(o.start>=o.end)return 'Проверьте время окончания';
  if(o.day===source&&o.start===l.start&&o.end===l.end&&o.room===l.room)return 'Измените дату, время или аудиторию';
  if(lessons(o.day).some(v=>!(v.id===id&&source===o.day)&&!v.archived&&o.start<v.end&&o.end>v.start))return 'На это время уже назначена пара';
  const moved={...l,room:o.room,start:o.start,end:o.end,id:uid(),date:o.day,weekday:weekday(o.day),parity:'once',movedFrom:source};
  (g.changes??={})[key]={id,title:l.title,start:l.start,end:l.end,movedTo:o.day,copy:moved.id};
  g.exceptions.push(key);g.lessons.push(moved);save();go('schedule',o.day);toast('Пара перенесена')
 },'Перенести')
}
function cancelClass(id){
 const g=group(),l=g.lessons.find(x=>x.id===id),key=current+'|'+id;
 if(!l)return;
 if(Object.keys(g.marks[key]||{}).length){show('В журнале есть отметки','<p>Отменить можно только незаполненное занятие.</p>');return}
 confirmChange('Отменить пару?',esc(l.title)+' · '+fmt(current)+'. Её можно будет восстановить в расписании.',()=>{
  (g.changes??={})[key]={id,title:l.title,start:l.start,end:l.end,movedTo:''};g.exceptions.push(key)
 },'Отменить пару')
}
function reinstate(d,id){
 const g=group(),key=d+'|'+id,event=g.changes?.[key];if(!event)return;
 if(event.copy&&Object.keys(g.marks[event.movedTo+'|'+event.copy]||{}).length){show('В журнале есть отметки','<p>Перенесённое занятие уже заполнено. Оно сохранено на новой дате.</p>');return}
 confirmChange('Восстановить пару?',esc(event.title)+' · '+fmt(d)+' · '+esc(event.start)+(event.copy?'. Перенесённая копия исчезнет.':''),()=>{
  if(event.copy)g.lessons=g.lessons.filter(l=>l.id!==event.copy);
  delete g.changes[key];g.exceptions=g.exceptions.filter(k=>k!==key)
 },'Восстановить')
}
function editLesson(id,day=current){
 const g=group(),l=g.lessons.find(l=>l.id===id);
 const types=['Лекция','Практика','Семинар','Лабораторная','Консультация','Экзамен'];
 const recent=[...new Map([...g.lessons].reverse().map(v=>[JSON.stringify([v.title,v.type,v.room,v.teacher]),v])).values()].slice(0,30);
 const templates=!l&&recent.length?'<label>Заполнить из расписания<select id="reuse"><option value="">Новая пара</option>'+recent.map((v,i)=>'<option value="'+i+'">'+esc([v.title,v.type,v.room,v.teacher].filter(Boolean).join(' · '))+'</option>').join('')+'</select></label>':'';
 const minutes=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
 const ranges=[...new Set([...g.lessons.map(v=>v.start+'–'+v.end),'09:00–10:30','10:45–12:15','13:00–14:30','14:45–16:15','16:30–18:00','18:15–19:45'])].sort();
 const free=([a,b],d)=>!lessons(d).some(v=>v.id!==id&&v.start<b&&v.end>a);
 const suggested=ranges.map(r=>r.split('–')).find(slot=>free(slot,day))||['09:00','10:30'];
 const slots='<div class="slots" aria-label="Время пары">'+ranges.map(r=>'<button type="button" data-slot="'+r+'">'+r+'</button>').join('')+'</div>';
 show(l?'Изменить пару':'Добавить пару',templates+input('Предмет','title',l?.title)+
 '<div class="pair">'+input('Дата','day',day,'date','required min="0001-01-01" max="9999-12-31"')+input('Аудитория','room',l?.room,'text','maxlength="30"')+'</div>'+
 slots+'<div class="pair">'+input('Начало','start',l?.start||suggested[0],'time')+input('Конец','end',l?.end||suggested[1],'time')+'</div><p id="overlap" role="status" hidden></p>'+
 select('Вид занятия','type',Object.fromEntries(types.map(v=>[v,v])),l?.type)+
 select('Повторять','parity',{once:'Только в эту дату',all:'Каждую неделю',odd:'По нечётным неделям',even:'По чётным неделям'},l&&!l.date?l.parity:'once')+
 '<div id="series-range" hidden>'+input('Последняя дата серии','seriesEnd',l?.seriesEnd,'date','max="9999-12-31"')+'<details><summary>Каникулы</summary><div class="pair">'+input('С','breakStart',l?.breakStart,'date','')+input('По','breakEnd',l?.breakEnd,'date','')+'</div></details></div>'+
 input('Преподаватель','teacher',l?.teacher,'text','maxlength="90"')+(!l?'<label class="inline another"><input type="checkbox" name="another">После сохранения добавить ещё пару</label>':'')+(l&&!l.date?'<p class="fine">Изменения затронут всю серию. Уже заполненные занятия сохранятся в журнале.</p>':''),o=>{
 if(!o.title)return 'Введите название предмета';
 if(o.start>=o.end)return 'Конец занятия должен быть позже начала';
 if(!['once','all',weekType(o.day)].includes(o.parity))return 'Выбранная дата не совпадает с чётностью недели';
 const collision=lessons(o.day).find(v=>v.id!==id&&v.start===o.start&&v.end===o.end&&v.title.trim().toLowerCase()===o.title.toLowerCase()&&v.type===o.type&&v.room===o.room&&v.teacher===o.teacher);
 if(collision)return 'Такая пара уже есть в этот день.';
 if(o.parity==='once'){
   o.seriesStart=o.seriesEnd=o.breakStart=o.breakEnd='';
 }else{
   o.seriesStart=l&&!l.date?(l.seriesStart||''):o.day;
   if(o.seriesEnd&&o.seriesEnd<o.day)return 'Окончание серии раньше выбранной даты';
   if(Boolean(o.breakStart)!==Boolean(o.breakEnd)||o.breakStart>o.breakEnd)return 'Проверьте обе даты каникул';
   if(o.seriesEnd){
     if(dt(o.seriesEnd)-dt(o.day)>366*86400000)return 'Выберите срок в пределах учебного года';
     const matches=[];
     for(let d=o.day;d<=o.seriesEnd;d=shift(d,7)){
       if(o.parity!=='all'&&o.parity!==weekType(d)||o.breakStart&&d>=o.breakStart&&d<=o.breakEnd)continue;
       if(lessons(d).some(v=>v.id!==id&&v.start<o.end&&v.end>o.start))matches.push(d);
       if(d>='9999-12-25')break;
     }
     if(matches.length&&!confirm('Пересечений — '+matches.length+'. Даты — '+matches.slice(0,5).map(d=>fmt(d)).join(', ')+'. Сохранить обе пары?'))return 'Измените время или даты серии';
   }
 }
 const another=o.another;delete o.another;
 const newLesson={...o,id:l?.id||uid(),weekday:weekday(o.day),date:o.parity==='once'?o.day:''};delete newLesson.day;
 if(l){
   Object.assign(l,newLesson);
   const key=o.day+'|'+id;
   if(g.history[key])g.history[key]={title:o.title,type:o.type,start:o.start,end:o.end,room:o.room,teacher:o.teacher};
  }else g.lessons.push(newLesson);
 current=o.day;save();
 if(page==='journal')go('journal',current,newLesson.id);else go('schedule',current);
 toast('Расписание сохранено');
 if(another)queueMicrotask(()=>editLesson(undefined,current))
 },'Сохранить',delBtn('dellesson',id))
 const form=modal.querySelector('form'),fields=form.elements;
 modal.scrollTop=0;
 fields.parity.onchange=()=>{form.querySelector('#series-range').hidden=fields.parity.value==='once'};
 fields.parity.onchange();
 const grid=form.querySelector('.slots');
 // The canvas and non-WebGL highlight share the exact same rounded apertures.
 const clipSlots=()=>{
  const path=[...grid.querySelectorAll('[data-slot]')].map(btn=>{
   const x=btn.offsetLeft,y=btn.offsetTop,w=btn.offsetWidth,h=btn.offsetHeight;
   const r=Math.min(parseFloat(getComputedStyle(btn).borderTopLeftRadius),w/2,h/2);
   const arc='a'+r+' '+r+' 0 0 1 ';
   return 'M'+(x+r)+' '+y+'h'+(w-2*r)+arc+r+' '+r+'v'+(h-2*r)+arc+(-r)+' '+r+'h'+(2*r-w)+arc+(-r)+' '+(-r)+'v'+(2*r-h)+arc+r+' '+(-r)+'Z';
  }).join('');
  grid.style.clipPath='path("'+path+'")';
 };
 grid.slotObserver=new ResizeObserver(clipSlots);
 grid.slotObserver.observe(grid);
 clipSlots();
 const clashes=()=>{
  const {start,end,day}=fields;
  const chosen=[...grid.querySelectorAll('[data-slot]')].find(btn=>{
   return btn.dataset.slot===start.value+'–'+end.value;
  });
  grid.querySelectorAll('[data-slot]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn===chosen)));
  if(chosen)window.updateTrack?.(grid,chosen.dataset.slot);
  else {
   grid.querySelector('[data-glass-highlight]')?.remove();
   window.releaseTrack?.(grid);
   grid.classList.remove('glass-track');
  }
  if(!day.value||!start.value||!end.value)return;
  const items=lessons(day.value).filter(v=>v.id!==id);
  const conflict=items.find(v=>v.start<end.value&&v.end>start.value);
  const label=$('#overlap');
  label.hidden=!conflict;
  label.textContent=conflict?'В это время есть пара «'+conflict.title+'» ('+conflict.start+'–'+conflict.end+'). Можно сохранить обе.':'';
  form.querySelectorAll('[data-slot]').forEach(btn=>{
   const [a,b]=btn.dataset.slot.split('–');

   btn.classList.toggle('busy',items.some(v=>v.start<b&&v.end>a));
  });
 };
 form.querySelector('.slots').onclick=e=>{
  const slot=e.target.closest('[data-slot]');if(!slot)return;
  [fields.start.value,fields.end.value]=slot.dataset.slot.split('–');clashes()
 };
 let duration=minutes(fields.end.value)-minutes(fields.start.value);
 fields.start.onchange=()=>{
  const end=minutes(fields.start.value)+duration;
  if(duration>0&&end<1440)fields.end.value=clock(end);
  clashes()
 };
 fields.end.onchange=()=>{duration=minutes(fields.end.value)-minutes(fields.start.value);clashes()};
 fields.day.onchange=clashes;
 form.querySelector('[name=another]')?.addEventListener('change',e=>{
  form.querySelector('footer .primary').textContent=e.target.checked?'Сохранить и ещё':'Сохранить'
 });
 form.querySelector('.slots').addEventListener('click',()=>duration=minutes(fields.end.value)-minutes(fields.start.value));
 if(templates)$('#reuse').onchange=e=>{
  const item=recent[e.target.value];
  for(const name of ['title','room','teacher','type'])fields[name].value=item?.[name]||(name==='type'?types[0]:'')
 };
 clashes();
 if(l&&!l.movedFrom)modal.querySelector('.lesson-fields').insertAdjacentHTML('beforeend','<div class="row">'+action('reschedule:'+id,'Перенести')+action('cancelclass:'+id,'Отменить пару','btn danger')+'</div>')

}
function delLesson(id){
 const g=group(),l=g.lessons.find(l=>l.id===id);
 show('Удалить занятие?',(l.date?'':select('Что удалить','range',{one:'Пару за '+fmt(current),all:'Всю серию'},'one'))+'<p>Заполненные занятия останутся в журнале и отчётах.</p>',o=>{
 if(o.range==='one')g.exceptions.push(current+'|'+id);else g.lessons=g.lessons.filter(x=>x.id!==id);
 save();render()
 },'Удалить')
}
function search(){
 show('Поиск','<input type="search" placeholder="Предмет, студент или задача" aria-label="Поисковый запрос" id="query"><div id="results"></div>');
 const q=$('#query'),g=group();
 const all=[...Object.entries(pageMap).map(([k,[v,i]])=>['go:'+k,i,v,'Раздел']),
 ...g.students.map(s=>['student:'+s.id,'user-round',s.name,'Студент']),
 ...g.tasks.map(t=>['task:'+t.id,'circle-check-big',t.title,t.subject]),
 ...g.notes.map(n=>['note:'+n.id,'sticky-note',n.title,'Заметка',n.text]),
 ...g.lessons.map(l=>['findlesson:'+l.id,'calendar-days',l.title,(l.date?fmt(l.date):names[l.weekday])+' · '+l.start])];
 q.oninput=()=>{
 const items=all.filter(a=>a.slice(2).join(' ').toLowerCase().includes(q.value.toLowerCase().trim())).slice(0,20);
 $('#results').innerHTML=items.map(([a,i,t,s])=>action(a,icon(i,18)+esc(t)+'<small>'+esc(s)+'</small>','option')).join('')||'<p>Ничего не найдено</p>'
 };q.oninput();q.onkeydown=e=>{if(e.key==='Enter')$('#results button')?.click()}
}
function showGroups(){
 if(data.groups.length===1){go('group');return}
 show('Мои группы',data.groups.map(g=>action('group:'+g.id,esc(g.name)+(g.id===data.active?icon('check',18):''),'option')).join(''))
}
function backup(snapshot=data){
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify({version:2,data:snapshot})],{type:'application/json'}));a.download='StaroSTATT-'+date()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000)
}
function validate(d){
 const id=s=>typeof s==='string'&&/^[a-z0-9-]+$/i.test(s)&&!(s in Object.prototype);
 const str=s=>typeof s==='string',day=s=>str(s)&&/^\d{4}-\d\d-\d\d$/.test(s)&&iso(dt(s))===s;
 const list=(a,test)=>Array.isArray(a)&&new Set(a.map(x=>x.id)).size===a.length&&a.every(x=>id(x.id)&&test(x));
 const lesson=x=>str(x.title)&&str(x.type)&&[x.start,x.end].every(v=>str(v)&&/^\d\d:\d\d$/.test(v));
 const dict=(o,test)=>o&&o.constructor===Object&&Object.entries(o).every(([k,v])=>day(k.split('|')[0])&&id(k.split('|')[1])&&k.split('|').length===2&&test(v));
 return str(d.name)&&list(d.groups,g=>str(g.name)&&Array.isArray(g.exceptions)&&list(g.students,s=>str(s.name)&&(!s.archivedFrom||day(s.archivedFrom)))&&window.validJournalUndo(g)&&list(g.tasks,t=>str(t.title)&&day(t.due))&&list(g.notes,n=>str(n.title))&&list(g.lessons,l=>lesson(l)&&['seriesStart','seriesEnd','breakStart','breakEnd'].every(k=>!l[k]||day(l[k]))&&(!l.date||day(l.date))&&Number.isInteger(l.weekday))&&dict(g.history,lesson)&&dict(g.marks,m=>Object.entries(m).every(([k,r])=>id(k)&&['','present','absent','excused','late','early'].includes(r.status)&&str(r.note)&&Number.isInteger(r.answers))))&&d.groups.some(g=>g.id===d.active)
}
document.addEventListener('change',async e=>{
 const el=e.target;
 if(el.dataset.pref){data[el.dataset.pref]=el.checked;save()}
 if(el.id==='backup-file'&&el.files[0]){
 try{
 const obj=JSON.parse(await el.files[0].text());if(obj.version!==2||!validate(obj.data))throw Error();
 show('Восстановить данные?','<p>Групп в файле — '+obj.data.groups.length+'.</p><ul>'+obj.data.groups.map(g=>'<li>'+esc(g.name)+' · студентов '+g.students.length+' · занятий с отметками '+Object.keys(g.marks).length+'</li>').join('')+'</ul><p>Будут заменены все группы и настройки '+(account.user?'аккаунта':'на этом устройстве')+'. Сначала сохраните текущие данные.</p>'+action('backup','Скачать текущую копию','btn')+'<p></p>',()=>{
 if(!account.user){
   try{localStorage.setItem(localKey,JSON.stringify(obj.data));unreadable=false}
   catch{return 'Не удалось сохранить копию. Текущий журнал не изменён.'}
 }
 data=obj.data;save();go('home')},'Восстановить')
 }catch{toast('Не удалось прочитать копию StaroSTATT этой версии')}
 el.value=''
 }
});
function closeMenu(){document.body.classList.remove('menu-open');document.querySelector('main').inert=false;$('#dock').inert=false}
document.addEventListener('keydown',e=>{
 if(!data)return;
 if(e.key==='Escape')closeMenu();
 if((e.metaKey||e.ctrlKey)&&e.code==='KeyK'&&!$('dialog[open]')){e.preventDefault();search()}
});
$('#veil').onclick=closeMenu;
document.addEventListener('click',e=>{
 const b=e.target.closest('button[data-action]');if(!b)return;
 const [a,id,ref]=b.dataset.action.split(':');if(!data&&!['login','register','reset'].includes(a))return;const g=data&&group();
 switch(a){
 case 'menu': document.body.classList.add('menu-open');$('main').inert=true;$('#dock').inert=true;$('#rail .mobile').focus();break;
 case 'closemenu':closeMenu();break;
 case 'close':modal.close();break;
 case 'go':go(id,id==='schedule'?current:date());break;
 case 'search':search();break;
 case 'switch':showGroups();break;
 case 'group':data.active=id;save();go('home');break;
 case 'reschedule':reschedule(id);break;
 case 'cancelclass':cancelClass(id);break;
 case 'reinstate':reinstate(id,ref);break;
 case 'profile':profile();break;
 case 'register':case 'login':case 'reset':credentials(a);break;
 case 'avatar':editAvatar();break;
 case 'logout':case 'discard':signOut(a==='discard');break;
 case 'sync':save();modal.close();break;
 case 'rename':show('Профиль',input('Ваше имя','name',data.name,'text','required maxlength="32"'),o=>{if(!o.name)return 'Укажите имя';data.name=o.name;save();render()});break;
 case 'bell':data.seen=signal();save();show('Уведомления',urgent().length?'<p>Дедлайны до завтра включительно</p>'+taskRows(urgent(),'mini'):blank('bell','Срочных дел нет'));break;
 case 'day':case 'week':{
 const d=a==='day'?id:shift(current,+id);
 if(page==='schedule')go('schedule',d);else{current=d;agenda()}
 if(motion()&&$('.lessons'))gsap.from('.lessons',{y:4,overwrite:true,opacity:.35,duration:.23,clearProps:'opacity,transform'});
 break}
 case 'pickdate':show('Перейти к дате',input('Дата','day',current,'date','required min="0001-01-01" max="9999-12-31"'),o=>{if(page==='home'){current=o.day;agenda()}else go('schedule',o.day)},'Перейти');break;
 case 'next':go('journal',id,ref);break;
 case 'journal':go('journal',current,id);break;
 case 'journalday':go('journal',id);break;
 case 'student':{const student=g.students.find(s=>s.id===id);go('group');const inp=$('.gr-panel input');inp.value=student.name;inp.dispatchEvent(new Event('input',{bubbles:true}));break}
 case 'findlesson':{
 const l=g.lessons.find(v=>v.id===id);let d=l.date||date();
 if(!l.date)for(let i=0;i<366;i++){d=shift(date(),i);if(lessons(d).some(x=>x.id===id))break}
 go('schedule',d);break}
 case 'flip':confirmChange('Поменять чётность недель?','Чётные и нечётные недели в расписании группы поменяются местами. Уже выставленные отметки сохранятся.',()=>g.flip=!g.flip,'Поменять');break;
 case 'newlesson':editLesson(undefined,id||current);break;case 'editlesson':editLesson(id);break;
 case 'dellesson':delLesson(id);break;
 case 'filter':filter=id;tasks();break;
 case 'newtask':case 'task':task(id);break;
 case 'newnote':case 'note':note(id);break;
 case 'deltask':confirmChange('Удалить дедлайн?','Задача будет удалена из списка группы.',()=>g.tasks=g.tasks.filter(t=>t.id!==id));break;
 case 'delnote':confirmChange('Удалить заметку?','Текст заметки будет удалён.',()=>g.notes=g.notes.filter(t=>t.id!==id));break;
 case 'check':{
 const t=g.tasks.find(v=>v.id===id);t.done=!t.done;
 b.disabled=true;const inside=modal.contains(b);b.closest('.task-row').classList.toggle('done',t.done);save();
 const update=()=>{if(page==='home')pending();if(page==='tasks')tasks();if(inside&&modal.open&&modal.querySelector('#modal-heading').textContent==='Уведомления')modal.close()};
 if(motion())gsap.to(b.closest('.task-row'),{opacity:0,scale:.985,delay:.13,duration:.17,onComplete:update});else update();
 toast(t.done?'Задача выполнена':'Задача возвращена');
 if(!inside)$('#toast').insertAdjacentHTML('beforeend',action('undoTask:'+id,'Отменить','undo-task'));
 break}
 case 'undoTask':{
  const t=g.tasks.find(v=>v.id===id);
  if(t){t.done=!t.done;save();if(page==='home')pending();if(page==='tasks')tasks();toast('Действие отменено')}
  break}
 case 'draft':backup(account.drafts()[+id].data);break;
 case 'dismissdraft':if(confirm('Удалить эту локальную копию без возможности восстановления?')){account.dismissDraft(account.drafts()[+id]);settings()}break;
 case 'backup':backup();break;case 'restore':$('#backup-file').click();break;
 }
});
matchMedia('(max-width: 860px)').addEventListener('change',closeMenu);
let lastDay=date(),lastTime=new Date().toTimeString().slice(0,5);
setInterval(()=>{
 if(!data||$('dialog[open]'))return;
 const time=new Date().toTimeString().slice(0,5);
 if(lastDay!==date()){
  if(current===lastDay&&page==='home')current=date();
  lastDay=date();if(page==='home'||page==='tasks')render();else shell();
 }else if(page==='home'&&lessons(date()).some(l=>[l.start,l.end].some(t=>t>lastTime&&t<=time))){
  if(current===date())agenda();
  $('.welcome-copy').innerHTML=banner();
 }
 lastTime=time;
},15000);
openLocal();
})();
