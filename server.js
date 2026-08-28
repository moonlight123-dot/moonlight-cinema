const express=require('express');
const path=require('path');
const fs=require('fs');
const crypto=require('crypto');

const app=express();
const PORT=process.env.PORT||3000;
const DB=path.join(__dirname,'data.json');
const ADMIN_USER=process.env.ADMIN_USER||'levor1105';
const ADMIN_PASSWORD=process.env.ADMIN_PASSWORD||'';
const ADMIN_PHONE=(process.env.ADMIN_PHONE||'95999102').replace(/\D/g,'');
const ADMIN_PHONE_E164=ADMIN_PHONE.length===8?'+976'+ADMIN_PHONE:'';
const sessions=new Map();

app.use(express.json({limit:'2mb'}));
app.use(express.urlencoded({extended:true}));
app.use(express.static(__dirname));

const defaults={
  orders:[],
  movies:[
    {id:'spiderman',name:'Spider-Man: Brand New Day',genre:'Action / Adventure',date:'2026-09-05',price:10000,img:'spiderman-home.jpg'},
    {id:'odyssey',name:'The Odyssey',genre:'Adventure / Fantasy',date:'2026-09-05',price:10000,img:''},
    {id:'toy-story-5',name:'Toy Story 5',genre:'Animation / Family',date:'2026-09-05',price:10000,img:''},
    {id:'oak-street',name:'The End of Oak Street',genre:'Sci-Fi / Mystery',date:'2026-09-05',price:10000,img:''},
    {id:'hunger-games',name:'The Hunger Games: Sunrise on the Reaping',genre:'Action / Adventure',date:'2026-11-20',price:10000,img:''}
  ],
  shows:[
    {id:'show-1900',movie:'Spider-Man: Brand New Day',date:'2026-09-05',time:'19:00',price:10000},
    {id:'show-2030',movie:'Spider-Man: Brand New Day',date:'2026-09-05',time:'20:30',price:10000},
    {id:'show-2130',movie:'The Odyssey',date:'2026-09-05',time:'21:30',price:10000}
  ],
  expenses:[],notifications:[],
  settings:{org:'MOONLIGHT STAGE',admin:ADMIN_USER,price:10000,seats:450,phone:'95999102',email:'zoruurutsu333@gmail.com',domain:'moonlightcinema.mn',account:'5205155892',address:'Даланзадгад, Өмнөговь'} ,
  content:{hero:'spiderman-home.jpg',headline:'SPIDER-MAN — BRAND NEW DAY',sub:'Moonlight Cinema • Dalanzadgad'}
};

function load(){
  try{const d=JSON.parse(fs.readFileSync(DB,'utf8'));return {...defaults,...d,settings:{...defaults.settings,...(d.settings||{})},content:{...defaults.content,...(d.content||{})}}}
  catch{return JSON.parse(JSON.stringify(defaults))}
}
function save(db){fs.writeFileSync(DB,JSON.stringify(db,null,2))}
function now(){return new Date().toISOString()}
function id(prefix='ML'){return prefix+'-'+Date.now().toString(36).toUpperCase()+'-'+crypto.randomBytes(3).toString('hex').toUpperCase()}
function cleanPhone(v){return String(v||'').replace(/\D/g,'').slice(-8)}
function smsPhone(v){const p=cleanPhone(v);return p.length===8?'+976'+p:null}
function showKey(o){return `${o.movie}|${o.showDate||o.date||''}|${o.show||''}`}

function auth(req,res,next){
  const token=req.headers['x-admin-token'];
  if(token&&sessions.has(token)) return next();
  if(req.headers['x-admin-user']===ADMIN_USER&&req.headers['x-admin-password']===ADMIN_PASSWORD&&ADMIN_PASSWORD) return next();
  return res.status(401).json({error:'Unauthorized'});
}

async function sendSMS(to,message){
  const sid=process.env.TWILIO_ACCOUNT_SID,token=process.env.TWILIO_AUTH_TOKEN,from=process.env.TWILIO_FROM;
  if(!sid||!token||!from||!to)return {sent:false,reason:'SMS provider not configured'};
  try{
    const body=new URLSearchParams({To:to,From:from,Body:message});
    const r=await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,{method:'POST',headers:{Authorization:'Basic '+Buffer.from(sid+':'+token).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},body});
    const j=await r.json();return r.ok?{sent:true,sid:j.sid}:{sent:false,reason:j.message||'Twilio error'};
  }catch(e){return {sent:false,reason:e.message}}
}
async function notifyAdmin(message){return sendSMS(ADMIN_PHONE_E164,message)}
function addNotification(db,type,message,order){db.notifications=db.notifications||[];db.notifications.push({id:Date.now(),type,message,orderCode:order?.code||'',read:false,createdAt:now()});if(db.notifications.length>300)db.notifications=db.notifications.slice(-300)}

app.get('/api/health',(req,res)=>res.json({ok:true,service:'moonlight-cinema',time:now()}));
app.get('/api/public-state',(req,res)=>{const db=load();const active=db.orders.filter(o=>o.status==='PAID'||(o.status==='PENDING'&&(!o.expiresAt||new Date(o.expiresAt)>new Date())));res.json({movies:db.movies,shows:db.shows,settings:db.settings,content:db.content,occupied:active.map(o=>({movie:o.movie,show:o.show,showDate:o.showDate,seats:o.seats,status:o.status}))})});

app.post('/api/admin/login',(req,res)=>{
  if(!ADMIN_PASSWORD)return res.status(503).json({error:'Render дээр ADMIN_PASSWORD тохируулаагүй байна.'});
  if(req.body?.username===ADMIN_USER&&req.body?.password===ADMIN_PASSWORD){const token=crypto.randomBytes(32).toString('hex');sessions.set(token,{user:ADMIN_USER,created:Date.now()});return res.json({ok:true,username:ADMIN_USER,token})}
  res.status(401).json({error:'Нэвтрэх мэдээлэл буруу'});
});

app.post('/api/orders',async(req,res)=>{
  const db=load(),b=req.body;const seats=Array.isArray(b.seats)?[...new Set(b.seats.map(x=>String(x).trim()).filter(Boolean))]:[];
  if(!b.name||!cleanPhone(b.phone)||!b.movie||!b.show||!seats.length)return res.status(400).json({error:'Нэр, утас, кино, сеанс, суудал шаардлагатай'});
  if(seats.length>10)return res.status(400).json({error:'Нэг захиалгаар 10 хүртэл суудал сонгоно'});
  const showDate=String(b.showDate||b.date||'');
  const active=db.orders.filter(o=>o.status==='PAID'||(o.status==='PENDING'&&(!o.expiresAt||new Date(o.expiresAt).getTime()>Date.now())));
  const occupied=new Set(active.filter(o=>showKey(o)===`${b.movie}|${showDate}|${b.show}`).flatMap(o=>o.seats));
  if(seats.some(s=>occupied.has(s)))return res.status(409).json({error:'Сонгосон суудлын аль нэг нь энэ сеанст аль хэдийн захиалагдсан байна'});
  const amount=Number(b.amount)||seats.length*Number(db.settings?.price||10000);
  const o={code:id(),name:String(b.name).trim(),phone:cleanPhone(b.phone),email:String(b.email||'').trim(),movie:String(b.movie),show:String(b.show),showDate,seats,amount,status:'PENDING',seen:false,paymentMethod:'MANUAL_QR',paymentRef:String(b.paymentRef||'').trim(),createdAt:now(),expiresAt:new Date(Date.now()+10*60*1000).toISOString()};
  db.orders.push(o);addNotification(db,'NEW_ORDER',`Шинэ захиалга ${o.code} — ${o.name} — ${o.amount.toLocaleString()}₮`,o);save(db);
  const sms=await notifyAdmin(`MOONLIGHT: Шинэ захиалга ${o.code}. ${o.name}, ${o.show} ${o.seats.join(',')}, ${o.amount.toLocaleString()}₮. Admin дээр шалгана уу.`);o.notification={adminSmsSent:sms.sent,adminSmsReason:sms.reason||''};save(db);res.status(201).json(o);
});

app.get('/api/orders',auth,(req,res)=>{const db=load(),t=Date.now();db.orders.forEach(o=>{if(o.status==='PENDING'&&o.expiresAt&&new Date(o.expiresAt).getTime()<=t)o.status='EXPIRED'});save(db);res.json(db.orders)});
app.post('/api/orders/:code/confirm',auth,async(req,res)=>{const db=load(),o=db.orders.find(x=>x.code===req.params.code);if(!o)return res.status(404).json({error:'Order not found'});if(o.status!=='PENDING')return res.status(400).json({error:'Энэ захиалгыг баталгаажуулах боломжгүй: '+o.status});const conflict=db.orders.some(x=>x.code!==o.code&&x.status==='PAID'&&showKey(x)===showKey(o)&&x.seats.some(s=>o.seats.includes(s)));if(conflict)return res.status(409).json({error:'Эдгээр суудлын зарим нь аль хэдийн PAID болсон байна'});o.status='PAID';o.seen=true;o.confirmedBy=ADMIN_USER;o.confirmedAt=now();addNotification(db,'PAYMENT_CONFIRMED',`${o.code} төлбөр баталгаажлаа`,o);save(db);const customerSms=await sendSMS(smsPhone(o.phone),`MOONLIGHT CINEMA: ${o.code} баталгаажлаа. ${o.movie}, ${o.show}, ${o.seats.join(', ')}. Дүн: ${o.amount.toLocaleString()}₮.`);o.notification={...(o.notification||{}),customerSmsSent:customerSms.sent,customerSmsReason:customerSms.reason||''};save(db);res.json(o)});
app.post('/api/orders/:code/cancel',auth,(req,res)=>{const db=load(),o=db.orders.find(x=>x.code===req.params.code);if(!o)return res.status(404).json({error:'Order not found'});if(o.status==='PAID')return res.status(400).json({error:'PAID захиалгыг эндээс цуцлахгүй'});o.status='CANCELLED';o.seen=true;o.cancelledAt=now();o.cancelledBy=ADMIN_USER;save(db);res.json(o)});

app.get('/api/notifications',auth,(req,res)=>res.json((load().notifications||[]).slice(-100).reverse()));
app.post('/api/notifications/read',auth,(req,res)=>{const db=load();(db.notifications||[]).forEach(n=>n.read=true);save(db);res.json({ok:true})});

app.get('/api/movies',(req,res)=>res.json(load().movies||[]));
app.put('/api/movies',auth,(req,res)=>{const db=load();db.movies=Array.isArray(req.body.movies)?req.body.movies:[];save(db);res.json(db.movies)});
app.get('/api/shows',(req,res)=>res.json(load().shows||[]));
app.put('/api/shows',auth,(req,res)=>{const db=load();db.shows=Array.isArray(req.body.shows)?req.body.shows:[];save(db);res.json(db.shows)});
app.get('/api/settings',auth,(req,res)=>res.json(load().settings||{}));
app.put('/api/settings',auth,(req,res)=>{const db=load();db.settings={...db.settings,...(req.body.settings||{})};save(db);res.json(db.settings)});
app.get('/api/content',auth,(req,res)=>res.json(load().content||{}));
app.put('/api/content',auth,(req,res)=>{const db=load();db.content={...db.content,...(req.body.content||{})};save(db);res.json(db.content)});
app.get('/api/finance',auth,(req,res)=>{const db=load();const income=db.orders.filter(o=>o.status==='PAID').reduce((a,o)=>a+Number(o.amount||0),0);const expense=(db.expenses||[]).reduce((a,e)=>a+Number(e.amount||0),0);res.json({income,expense,profit:income-expense,orders:db.orders.length,expenses:db.expenses||[]})});
app.post('/api/expenses',auth,(req,res)=>{const db=load();const e={id:id('EXP'),date:req.body.date||new Date().toISOString().slice(0,10),category:req.body.category||'Other',amount:Number(req.body.amount)||0,note:req.body.note||''};db.expenses=db.expenses||[];db.expenses.push(e);save(db);res.status(201).json(e)});
app.delete('/api/expenses/:id',auth,(req,res)=>{const db=load();db.expenses=(db.expenses||[]).filter(e=>e.id!==req.params.id);save(db);res.json({ok:true})});

app.post('/api/ai/assistant',auth,async(req,res)=>{
  const db=load();const summary={totalOrders:db.orders.length,pending:db.orders.filter(o=>o.status==='PENDING').length,paid:db.orders.filter(o=>o.status==='PAID').length,cancelled:db.orders.filter(o=>o.status==='CANCELLED').length,revenue:db.orders.filter(o=>o.status==='PAID').reduce((a,o)=>a+Number(o.amount||0),0),expenses:(db.expenses||[]).reduce((a,e)=>a+Number(e.amount||0),0),topMovies:Object.entries(db.orders.reduce((a,o)=>(a[o.movie]=(a[o.movie]||0)+1,a),{})).sort((a,b)=>b[1]-a[1]).slice(0,5)};
  const question=String(req.body?.question||'Moonlight Cinema-ийн өнөөдрийн бизнесийн байдлыг шинжилж, Admin-д хэрэгтэй 5 зөвлөмж өг.');
  if(process.env.OPENAI_API_KEY){try{const r=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+process.env.OPENAI_API_KEY},body:JSON.stringify({model:process.env.OPENAI_MODEL||'gpt-5-mini',input:`You are Moonlight Cinema's business assistant in Dalanzadgad, Mongolia. Answer in Mongolian. Do not invent numbers. Data: ${JSON.stringify(summary)}. Admin question: ${question}`})});const j=await r.json();if(r.ok){const text=j.output_text||(j.output||[]).flatMap(x=>x.content||[]).map(x=>x.text||'').join('\n')||'AI хариу хоосон байна.';return res.json({ok:true,source:'openai',answer:text,summary})}}catch(e){}}
  const profit=summary.revenue-summary.expenses;const advice=[`Одоогоор ${summary.paid} PAID, ${summary.pending} PENDING захиалга байна.`,`Баталгаажаагүй захиалгыг Admin хэсгээс төлбөрийн баримттай тулгаж шалга.`,summary.topMovies.length?`Захиалга хамгийн ихтэй кино: ${summary.topMovies[0][0]} (${summary.topMovies[0][1]} захиалга).`:'Одоогоор борлуулалтын дата хангалтгүй байна.',`Орлого ${summary.revenue.toLocaleString()}₮, зарлага ${summary.expenses.toLocaleString()}₮, тооцоолсон ашиг ${profit.toLocaleString()}₮.`,'Сеанс бүрийн борлуулалт, сул суудлыг харьцуулж маркетинг болон цагийн хуваарийг оновчлоорой.'];res.json({ok:true,source:'local',answer:advice.join('\n'),summary});
});

app.listen(PORT,()=>console.log(`Moonlight Cinema backend running on port ${PORT}`));
