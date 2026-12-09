// The DBML parser, the warning rules, the SQL export and the column tags. Loaded by the app and by the product page.
// DBML subset parser: Table (alias, headercolor, column settings, inline ref, indexes, checks, notes),
// Ref (short and block form, composite columns, delete and update actions), Enum and TableGroup.
// Project, top-level Note, TablePartial and records blocks are skipped.
// ponytail: hand-written subset; swap for @dbml/core if full DBML or SQL import/export is needed.
const SAMPLE = `// Sample schema: a library's lending records.
// Edit it, or press New to start your own.

Table members {
  id int [pk, increment]
  email varchar(255) [unique, not null]
  full_name varchar
  joined_on date [not null]
}

Table authors {
  id int [pk]
  name varchar [not null]
}

Table books {
  id int [pk]
  isbn char(13) [unique]
  title varchar [not null]
  author_id int [ref: > authors.id]
  shelf varchar(8)
}

Table loans {
  id int [pk]
  book_id int [not null]
  member_id int [not null]
  status loan_status
  due_on date
  returned_on date
}

Enum loan_status {
  out
  returned
  overdue
}

Ref: loans.book_id > books.id
Ref: loans.member_id > members.id
`;

function tokenize(src){
  const out=[]; let i=0, line=1;
  const bad=m=>{const e=new Error(m); e.line=line; throw e};
  const word=/[^\s{}\[\]():,.<>\-'"`]+/y;
  while(i<src.length){
    const c=src[i];
    if(c==='\n'){out.push({type:'nl',v:'',line}); line++; i++; continue}
    if(/\s/.test(c)){i++; continue}
    if(src.startsWith('//',i)){while(i<src.length&&src[i]!=='\n')i++; continue}
    if(src.startsWith('/*',i)||src.startsWith("'''",i)){
      const close=c==='/'?'*/':"'''", e=src.indexOf(close,i+close.length);
      if(e<0) bad(c==='/'?'Comment is never closed':'Text block is never closed');
      if(c!=='/') out.push({type:'str',v:src.slice(i+3,e),line,q:"'"});
      line+=src.slice(i,e).split('\n').length-1; i=e+close.length; continue}
    if(c==='"'||c==="'"||c==='`'){
      let j=i+1; while(j<src.length&&src[j]!==c&&src[j]!=='\n'){if(src[j]==='\\')j++; j++}
      if(src[j]!==c) bad('Quote is never closed');
      const raw=src.slice(i+1,j);                      // \' and \\ are escapes in a single-quoted string only
      out.push({type:c==='"'?'id':'str',v:c==="'"?raw.replace(/\\(['\\])/g,'$1'):raw,line,q:c}); i=j+1; continue}
    if(src.startsWith('<>',i)){out.push({type:'rel',v:'<>',line}); i+=2; continue}
    if('<>-'.includes(c)){out.push({type:'rel',v:c,line}); i++; continue}
    if('{}[]():,.'.includes(c)){out.push({type:'p',v:c,line}); i++; continue}
    word.lastIndex=i; const m=word.exec(src);
    out.push({type:'w',v:m[0],line}); i+=m[0].length;
  }
  return out;
}

function parse(src){
  const tk=tokenize(src); let p=0;
  const tables=[], rawRefs=[], groups=[], byKey={};
  const peek=()=>tk[p], next=()=>tk[p++];
  const isP=(v,o)=>{const t=tk[p+(o||0)]; return !!t&&t.type==='p'&&t.v===v};
  const isW=v=>{const t=tk[p]; return !!t&&t.type==='w'&&t.v.toLowerCase()===v};
  const fail=(m,tok)=>{const e=new Error(m); e.line=(tok||tk[p]||tk[tk.length-1]||{line:1}).line; throw e};
  const skipNl=()=>{while(tk[p]&&tk[p].type==='nl')p++};
  const expectP=v=>{if(!isP(v)) fail('Expected "'+v+'"'); p++};
  const ident=()=>{const t=tk[p]; if(!t||(t.type!=='w'&&t.type!=='id')) fail('Expected a name'); p++; return t.v};
  // A dotted name. For a composite ref such as a.(x, y) the result ends with the first column and carries them all in .cols.
  const dotted=()=>{const parts=[ident()]; let cols=null;
    while(isP('.')&&!cols){p++;
      if(isP('(')){p++; cols=[ident()]; while(isP(',')){p++; cols.push(ident())} expectP(')')}
      else parts.push(ident())}
    if(cols){parts.push(cols[0]); parts.cols=cols}
    return parts};
  const partsOf=parts=>parts.length>1&&parts[0]==='public'?parts.slice(1):parts;
  const keyOf=parts=>partsOf(parts).join('.');
  const skipBlock=()=>{let d=0; do{const x=next(); if(!x) fail('Missing "}"'); if(x.type==='p'&&x.v==='{')d++; if(x.type==='p'&&x.v==='}')d--}while(d>0)};

  function settings(){
    expectP('['); const out={refs:[],checks:[],full:{},keys:[]};
    for(;;){
      skipNl(); const t=peek(); if(!t) fail('Missing "]"');
      if(isP(']')){p++; break}
      if(isP(',')){p++; continue}
      if(isW('ref')&&isP(':',1)){
        p+=2; const op=next(); if(!op||op.type!=='rel') fail('Expected <, >, - or <> after "ref:"',op||t);
        out.refs.push({op:op.v,to:dotted(),line:op.line}); continue}
      const key=[], vt=[]; let val=null, depth=0;
      while(peek()&&!(depth===0&&(isP(',')||isP(']')))){
        const x=next(); if(x.type==='nl') continue;
        if(x.type==='p'&&x.v==='(')depth++; if(x.type==='p'&&x.v===')')depth--;
        if(x.type==='p'&&x.v===':'&&val===null&&depth===0){val=''; continue}
        if(val===null) key.push(x.v.toLowerCase()); else{vt.push(x); if(val==='') val=x.v}
      }
      const k=key.join(' '); out[k]=val===null?true:val; out.keys.push({k,tok:t});
      if(vt.length) out.full[k]=vt.map(x=>x.v).join(' ');   // the whole value, for values of several words such as "set null"
      if(k==='check'&&vt.length) out.checks.push(out.full[k]);
      // default value as SQL text: 'text' stays a quoted string, `expr` and bare values (-1.5, true, null) pass through
      if(k==='default'&&vt.length) out.defaultSQL=vt.length===1&&vt[0].type==='str'&&vt[0].q==="'"?"'"+vt[0].v.replace(/'/g,"''")+"'":vt.map(x=>x.v).join('');
    }
    return out;
  }
  function readType(colTok){
    let s='', prevW=false;
    while(peek()&&peek().type!=='nl'&&!isP('}')&&!(isP('[')&&!isP(']',1))){
      const x=next(), w=x.type!=='p'&&x.type!=='rel'; if(w&&prevW)s+=' '; s+=x.v; prevW=w;
      // A type holds none of these. Without this check a slip such as  id int ref: > t.id  becomes part of the type name.
      if(x.type==='rel'||(x.type==='p'&&'{:'.includes(x.v))) fail('Unexpected "'+x.v+'" after column "'+colTok.v+'". Settings such as ref go inside [ ] after the type',x)}
    if(!s) fail('Column "'+colTok.v+'" needs a type',colTok);
    return s;
  }
  function addNode(n,tok){ if(byKey[n.key]) fail('"'+n.key+'" is defined twice',tok); byKey[n.key]=n; tables.push(n) }

  // The text of a note, written as  Note: 'text'  or  Note { 'text' }.
  function noteText(){
    if(isP(':')){p++; const x=next(); return x&&x.type==='str'?x.v.trim():null}
    expectP('{'); let s=null, x;
    while((x=next())&&!(x.type==='p'&&x.v==='}')) if(x.type==='str'&&s===null) s=x.v.trim();
    if(!x) fail('Note is missing "}"'); return s;
  }
  function parseChecks(t){
    expectP('{');
    for(;;){
      skipNl(); if(!peek()) fail('checks block is missing "}"');
      if(isP('}')){p++; break}
      const x=next(); if(x.type!=='str'||x.q!=='`') fail('Expected a check expression in backticks',x);
      const s=isP('[')?settings():{};
      t.checks.push({expr:x.v,name:typeof s.name==='string'?s.name:null});
    }
  }
  function parseIndexes(t){
    expectP('{');
    for(;;){
      skipNl(); if(!peek()) fail('indexes block is missing "}"');
      if(isP('}')){p++; break}
      const cols=[], one=()=>{const x=next();
        if(!x||(x.type!=='w'&&x.type!=='id'&&x.type!=='str')) fail('Expected a column name in indexes',x);
        cols.push(x.type==='str'?{expr:x.v}:{name:x.v})};
      if(isP('(')){p++; one(); while(isP(',')){p++; one()} expectP(')')} else one();
      const s=isP('[')?settings():{};
      // DBML has no partial indexes. By this app's convention, an index note that starts with "where" is the condition.
      const w=typeof s.note==='string'?s.note.match(/^\s*where\s+([\s\S]+)$/i):null;
      t.indexes.push({cols,unique:!!s.unique,pk:!!(s.pk||s['primary key']),
        name:typeof s.name==='string'?s.name:null,type:typeof s.type==='string'?s.type:null,where:w?w[1].trim():null});
    }
  }
  function parseTable(tok){
    const parts=partsOf(dotted()), key=parts.join('.'); let alias=null, color=null, note=null;
    if(isW('as')){p++; alias=ident()}
    if(isP('[')){const s=settings(); if(typeof s.headercolor==='string') color=s.headercolor; if(typeof s.note==='string') note=s.note}
    skipNl(); expectP('{');
    const t={key,title:key,parts,line:tok.line,alias,kind:'table',color,note,cols:[],indexes:[],checks:[]};
    for(;;){
      skipNl(); if(!peek()) fail('Table "'+key+'" is missing "}"',tok);
      if(isP('}')){p++; break}
      const c=peek();
      if(c.type==='w'&&/^(indexes|note|checks)$/i.test(c.v)&&(isP('{',1)||isP(':',1))){
        p++; const kw=c.v.toLowerCase();
        if(kw==='indexes') parseIndexes(t); else if(kw==='checks'&&isP('{')) parseChecks(t); else t.note=noteText();
        continue}
      const name=ident(), type=readType(c), s=isP('[')?settings():{refs:[],checks:[]};
      // An unknown setting is an error. Ignoring it hides slips such as [ref > t.id], where the colon is missing.
      (s.keys||[]).forEach(({k,tok})=>{ if(!/^(pk|primary key|not null|null|unique|increment|default|note|check)$/.test(k))
        fail(k.startsWith('ref')?'Write a ref as [ref: > table.column]':'Unknown column setting "'+k+'"',tok) });
      t.cols.push({name,type,line:c.line,pk:!!(s.pk||s['primary key']),notNull:!!s['not null'],unique:!!s.unique,increment:!!s.increment,
        def:typeof s.defaultSQL==='string'?s.defaultSQL:null,note:typeof s.note==='string'?s.note:null,checks:s.checks});
      s.refs.forEach(r=>rawRefs.push({a:[key,name],op:r.op,b:r.to,line:r.line}));
    }
    addNode(t,tok);
  }
  function parseEnum(tok){
    const parts=partsOf(dotted()), key=parts.join('.'); skipNl(); expectP('{');
    const t={key,title:key,parts,line:tok.line,alias:null,kind:'enum',color:null,note:null,cols:[],indexes:[],checks:[]};
    for(;;){
      skipNl(); if(!peek()) fail('Enum "'+key+'" is missing "}"',tok);
      if(isP('}')){p++; break}
      const v=peek(); t.cols.push({name:ident(),type:'',line:v.line,pk:false,note:null,checks:[]}); if(isP('['))settings();
    }
    addNode(t,tok);
  }
  function oneRef(){
    const a=dotted(), op=next();
    if(!op||op.type!=='rel') fail('Expected <, >, - or <> between the two columns',op);
    const b=dotted(), s=isP('[')?settings():{full:{}};
    rawRefs.push({a,op:op.v,b,line:op.line,del:s.full.delete,upd:s.full.update});
  }
  function parseRef(){
    if(!isP(':')&&!isP('{')) ident();
    if(isP(':')){p++; oneRef(); return}
    expectP('{');
    for(;;){skipNl(); if(!peek()) fail('Ref block is missing "}"'); if(isP('}')){p++; break} oneRef()}
  }

  skipNl();
  while(p<tk.length){
    const t=next(); if(t.type!=='w') fail('Unexpected "'+t.v+'"',t);
    const kw=t.v.toLowerCase();
    if(kw==='table') parseTable(t);
    else if(kw==='enum') parseEnum(t);
    else if(kw==='ref') parseRef();
    else if(kw==='tablegroup'){
      const g={name:ident(),color:null,line:t.line,raw:[]};
      if(isP('[')){const s=settings(); if(typeof s.color==='string') g.color=s.color}
      skipNl(); expectP('{');
      for(;;){
        skipNl(); if(!peek()) fail('TableGroup "'+g.name+'" is missing "}"',t);
        if(isP('}')){p++; break}
        const x=peek();
        if(x.type==='w'&&/^note$/i.test(x.v)&&(isP(':',1)||isP('{',1))){p++; noteText(); continue}
        g.raw.push({parts:dotted(),line:x.line});
      }
      groups.push(g)}
    else if(['project','note','tablepartial','records'].includes(kw)){
      while(peek()&&!isP('{'))p++; if(!peek()) fail('Expected "{" after '+t.v,t); skipBlock()}
    else fail('Unknown keyword "'+t.v+'". Expected Table, Ref or Enum',t);
    skipNl();
  }

  const find=k=>byKey[k]||tables.find(t=>t.alias===k);
  const end=(parts,line)=>{
    const bad=m=>{const e=new Error(m); e.line=line; throw e};
    if(parts.length<2) bad('A ref needs table.column, got "'+parts.join('.')+'"');
    const k=keyOf(parts.slice(0,-1)), t=find(k); if(!t) bad('Ref points to a table that does not exist: "'+k+'"');
    const cs=(parts.cols||[parts[parts.length-1]]).map(col=>{
      const c=t.cols.findIndex(x=>x.name===col); if(c<0) bad('Table "'+t.key+'" has no column "'+col+'"'); return c});
    return {t:t.key,c:cs[0],cs};                     // cs: every column of the ref; c: the first one
  };
  const act=v=>typeof v==='string'&&/^(cascade|restrict|set null|set default|no action)$/i.test(v.trim())?v.trim().toLowerCase():null;
  const refs=rawRefs.map(r=>{
    const a=end(r.a,r.line), b=end(r.b,r.line);
    if(a.cs.length!==b.cs.length){const e=new Error('Both sides of a ref need the same number of columns'); e.line=r.line; throw e}
    return {a,b,op:r.op,line:r.line,del:act(r.del),upd:act(r.upd)}});
  groups.forEach(g=>{
    g.tables=g.raw.map(x=>{const t=find(keyOf(x.parts));
      if(!t){const e=new Error('TableGroup "'+g.name+'" lists a table that does not exist: "'+keyOf(x.parts)+'"'); e.line=x.line; throw e}
      return t.key});
    delete g.raw});
  return {tables,refs,groups};
}

// Turns the text of an imported file into {name, dbml, pos}.
// Accepts a Schema Sketch export (JSON) or plain DBML text. Returns null for any other JSON.
function readImport(text, filename){
  const base=String(filename||'').replace(/\.[^.]*$/,'').slice(0,80)||'Imported diagram';
  let j; try{j=JSON.parse(text)}catch(e){return {name:base,dbml:text,pos:{}}}
  if(!j||typeof j!=='object'||typeof j.dbml!=='string') return null;
  const pos={};
  if(j.pos&&typeof j.pos==='object') for(const k of Object.keys(j.pos)){
    const p=j.pos[k]; if(k!=='__proto__'&&p&&Number.isFinite(p.x)&&Number.isFinite(p.y)) pos[k]={x:p.x,y:p.y}}
  return {name:(typeof j.name==='string'&&j.name.trim().slice(0,80))||base,dbml:j.dbml,pos};
}

// Finds likely design mistakes in a parsed schema. Returns [{line, table, msg}], sorted by line.
function lint(model){
  const out=[], by=new Map(model.tables.map(t=>[t.key,t])), linked=new Set();
  const warn=(line,table,msg)=>out.push({line,table,msg});
  // Type names that mean the same thing compare as equal. Lengths such as varchar(40) are ignored.
  const same={int:'integer',int4:'integer',serial:'integer',serial4:'integer',int8:'bigint',bigserial:'bigint',serial8:'bigint',
    int2:'smallint',smallserial:'smallint','character varying':'varchar',bool:'boolean',decimal:'numeric',timestamptz:'timestamp with time zone'};
  const base=s=>{s=String(s).toLowerCase().replace(/\(.*\)/,'').replace(/\s+/g,' ').trim(); return same[s]||s};
  // Every key or unique index of a table as {cols, unique}. Partial indexes and indexes on expressions do not count.
  const keys=t=>[{cols:t.cols.filter(c=>c.pk).map(c=>c.name),unique:true},
    ...t.cols.filter(c=>c.unique).map(c=>({cols:[c.name],unique:true})),
    ...t.indexes.filter(i=>!i.where&&i.cols.every(c=>c.name)).map(i=>({cols:i.cols.map(c=>c.name),unique:i.unique||i.pk}))].filter(k=>k.cols.length);
  const sameSet=(a,b)=>a.length===b.length&&a.every(x=>b.includes(x));
  const show=(t,ns)=>t.key+'.'+(ns.length>1?'('+ns.join(', ')+')':ns[0]);
  model.refs.forEach(r=>{
    linked.add(r.a.t); linked.add(r.b.t); if(r.op==='<>') return;
    const [f,to]=r.op==='<'?[r.b,r.a]:[r.a,r.b], F=by.get(f.t), T=by.get(to.t);   // F holds the foreign key
    const fn=f.cs.map(i=>F.cols[i].name), tn=to.cs.map(i=>T.cols[i].name);
    f.cs.forEach((ci,i)=>{const x=F.cols[ci], y=T.cols[to.cs[i]];
      if(base(x.type)!==base(y.type)) warn(r.line,F.key,'Type mismatch: '+F.key+'.'+x.name+' is '+x.type+', but '+T.key+'.'+y.name+' is '+y.type+'.')});
    if(!keys(T).some(k=>k.unique&&sameSet(k.cols,tn)))
      warn(r.line,T.key,show(T,tn)+' is the target of a ref but is not a primary key or unique. A database rejects that foreign key.');
  });
  const real=model.tables.filter(t=>t.kind==='table');
  real.forEach(t=>{
    // A table without a primary key is fine when some unique key still identifies each row (a join table, for example).
    if(!keys(t).some(k=>k.unique)) warn(t.line,t.key,'Table '+t.key+' has no primary key and no unique column, so two rows can be identical.');
    if(real.length>1&&!linked.has(t.key)) warn(t.line,t.key,'Table '+t.key+' has no relationships.');
  });
  return out.sort((a,b)=>a.line-b.line);
}

// Turns a parsed schema into PostgreSQL statements. Column types and default expressions pass through as written.
function toSQL(model, title){
  const q=s=>'"'+String(s).replace(/"/g,'""')+'"', tn=t=>t.parts.map(q).join('.'), lit=s=>"'"+String(s).replace(/'/g,"''")+"'";
  const by=new Map(model.tables.map(t=>[t.key,t]));
  const out=['-- PostgreSQL schema generated by Schema Sketch'+(title?' from "'+String(title).replace(/\s+/g,' ')+'"':'')];
  model.tables.filter(t=>t.kind==='enum').forEach(e=>out.push('CREATE TYPE '+tn(e)+' AS ENUM ('+e.cols.map(c=>lit(c.name)).join(', ')+');'));
  model.tables.filter(t=>t.kind==='table').forEach(t=>{
    const pk=[...new Set([...t.cols.filter(c=>c.pk).map(c=>c.name),
      ...t.indexes.filter(i=>i.pk).flatMap(i=>i.cols.filter(c=>c.name).map(c=>c.name))])];
    const lines=t.cols.map(c=>'  '+q(c.name)+' '+c.type+
      (c.increment&&!/serial/i.test(c.type)?' GENERATED BY DEFAULT AS IDENTITY':'')+
      (pk.length===1&&pk[0]===c.name?' PRIMARY KEY':'')+(c.notNull?' NOT NULL':'')+(c.unique?' UNIQUE':'')+(c.def!=null?' DEFAULT '+c.def:'')+
      c.checks.map(x=>' CHECK ('+x+')').join(''));
    if(pk.length>1) lines.push('  PRIMARY KEY ('+pk.map(q).join(', ')+')');
    t.checks.forEach(k=>lines.push('  '+(k.name?'CONSTRAINT '+q(k.name)+' ':'')+'CHECK ('+k.expr+')'));
    out.push('CREATE TABLE '+tn(t)+' (\n'+lines.join(',\n')+'\n);');
    t.indexes.filter(i=>!i.pk).forEach(i=>out.push('CREATE '+(i.unique?'UNIQUE ':'')+'INDEX '+(i.name?q(i.name)+' ':'')+'ON '+tn(t)+
      (i.type&&/^\w+$/.test(i.type)?' USING '+i.type:'')+' ('+i.cols.map(c=>c.name?q(c.name):'('+c.expr+')').join(', ')+')'+
      (i.where?' WHERE '+i.where:'')+';'));
    if(t.note) out.push('COMMENT ON TABLE '+tn(t)+' IS '+lit(t.note)+';');
    t.cols.filter(c=>c.note).forEach(c=>out.push('COMMENT ON COLUMN '+tn(t)+'.'+q(c.name)+' IS '+lit(c.note)+';'));
  });
  model.refs.forEach(r=>{
    const A=by.get(r.a.t), B=by.get(r.b.t), list=(t,e)=>e.cs.map(i=>q(t.cols[i].name)).join(', '), ca=list(A,r.a), cb=list(B,r.b);
    if(r.op==='<>'){out.push('-- Many-to-many between '+tn(A)+' ('+ca+') and '+tn(B)+' ('+cb+'). Add a join table for it.'); return}
    const [F,fc,T,tc]=r.op==='<'?[B,cb,A,ca]:[A,ca,B,cb];   // the "many" side holds the foreign key
    out.push('ALTER TABLE '+tn(F)+' ADD FOREIGN KEY ('+fc+') REFERENCES '+tn(T)+' ('+tc+')'+
      (r.del?' ON DELETE '+r.del.toUpperCase():'')+(r.upd?' ON UPDATE '+r.upd.toUpperCase():'')+';');
  });
  return out.join('\n\n')+'\n';
}

// Used by the diagram: which columns hold a foreign key, and the small tags after each column name.
function linkRefs(m){
  const by=new Map(m.tables.map(t=>[t.key,t])); m.tables.forEach(t=>t.fk=[]);
  m.refs.forEach(r=>{
    if(r.op==='<>') return;
    const [f,to]=r.op==='<'?[r.b,r.a]:[r.a,r.b], F=by.get(f.t), T=by.get(to.t), ns=to.cs.map(i=>T.cols[i].name);   // F holds the foreign key
    const tip='References '+T.key+'.'+(ns.length>1?'('+ns.join(', ')+')':ns[0])+(r.del?', on delete '+r.del:'')+(r.upd?', on update '+r.upd:'');
    f.cs.forEach(i=>F.fk.push([F.cols[i].name,tip]));
  });
}

function tagCols(t){
  // Small tags after each column name: PK, FK, UQ (UQ1, UQ2... when several columns are unique together), IX, CK, NN,
  // and a note mark. A star (UQ*, UQ1*, IX*) marks a partial index, which applies only to rows that match its condition.
  const tags=new Map(t.cols.map(c=>[c.name,[]])); let set=0;
  const add=(n,text,tip,accent)=>{
    const a=tags.get(n); if(!a) return; const x=a.find(x=>x.text===text);
    if(!x) a.push({text,tip,accent}); else if(!x.tip.split('; ').includes(tip)) x.tip+='; '+tip;
  };
  t.cols.forEach(c=>{ if(c.pk) add(c.name,'PK','Primary key',true) });
  t.indexes.forEach(ix=>{ if(ix.pk) ix.cols.forEach(c=>{ if(c.name) add(c.name,'PK','Primary key',true) }) });
  (t.fk||[]).forEach(([n,tip])=>add(n,'FK',tip));
  t.indexes.forEach(ix=>{
    const names=ix.cols.filter(c=>c.name).map(c=>c.name), star=ix.where?'*':'', cond=ix.where?', only where '+ix.where:'';
    if(ix.pk) return;
    if(ix.unique&&names.length>1){set++; names.forEach(n=>add(n,'UQ'+set+star,'Unique together: '+names.join(' + ')+cond))}
    else if(ix.unique) names.forEach(n=>add(n,'UQ'+star,'Unique'+cond));
    else names.forEach(n=>add(n,'IX'+star,'Indexed'+cond));
  });
  t.cols.forEach(c=>{ if(c.unique) add(c.name,'UQ','Unique'); (c.checks||[]).forEach(x=>add(c.name,'CK','Check: '+x)) });
  // A table check is shown on every column that its expression names. A check that names no column goes to the header tooltip.
  t.loose=[];
  (t.checks||[]).forEach(k=>{
    const hit=t.cols.filter(c=>new RegExp('(^|\\W)'+c.name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(\\W|$)').test(k.expr));
    if(hit.length) hit.forEach(c=>add(c.name,'CK','Check: '+k.expr)); else t.loose.push('CK  Check: '+k.expr);
  });
  t.cols.forEach(c=>{
    c.tags=tags.get(c.name); if(c.notNull&&!c.tags.some(x=>x.text==='PK')) c.tags.push({text:'NN',tip:'Not null'});
    if(c.note) c.tags.push({text:'ⓘ',tip:c.note});
  });
}
