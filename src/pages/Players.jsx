import { useState, useMemo, useEffect, useCallback, useRef } from "react";
import { normalizeDivisions, applyDivisions, capacityView, offListCount } from "../lib/divisionsEngine";
import { playerTimeline, divisionHealth, recipientEmails, invitedNotOpened, unpaidForDays } from "../lib/playerInsights";
import { computeScore, formatReturningBadge } from "../lib/playerScoring";
import CommitteeAdjustmentEditor from "../components/CommitteeAdjustmentEditor";
import { isWarn, needsInfo, ageBad, warnReasons, nlSearch, nlExplain, positionsOf } from "../lib/playerSearch";

const API   = window.grshConfig?.apiUrl || "/wp-json/grsh/v1";
const NONCE = window.grshConfig?.nonce  || "";
// True on the real site. Demo data is only ever used when this page runs outside WordPress.
const IS_LIVE = !!window.grshConfig?.apiUrl;

// ─── Mock data ────────────────────────────────────────────────────────────────
const MOCK_PLAYERS = [
  { id:1,  first_name:"Chris",  last_name:"Fontaine",  email:"c.fontaine@email.com",  phone:"+19165550101", age:48, position:"winger",     skill_tier_reported:"R1", skill_tier_assigned:null,  division_requested:"gold_open", player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:false, jersey_size:"L",      years_experience:12, committee_score_adjustment:0,  notes:"",                       returning_seasons:[2025,2024], history_seasons:2, comms:["Payment receipt sent · May 1"] },
  { id:2,  first_name:"Sarah",  last_name:"Mitchell",  email:"s.mitchell@email.com",  phone:"+19165550102", age:46, position:"defenseman", skill_tier_reported:"B3", skill_tier_assigned:null,  division_requested:"45a",       player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:false, jersey_size:"M",      years_experience:18, committee_score_adjustment:0,  notes:"",                       returning_seasons:[2026,2025,2024], history_seasons:3, comms:[] },
  { id:3,  first_name:"Tom",    last_name:"Breslin",   email:"t.breslin@email.com",   phone:"+19165550103", age:52, position:null, sub_positions:["center","winger"], skill_tier_reported:"R2", skill_tier_assigned:null,  division_requested:"senior_b",  player_type:"sub",     payment_status:"waived",  status:"approved",       sandbagging_flag:false, jersey_size:"XL",     years_experience:5,  committee_score_adjustment:0,  notes:"",                       returning_seasons:[], history_seasons:0, comms:[] },
  { id:4,  first_name:"Janet",  last_name:"Ruiz",      email:"j.ruiz@email.com",      phone:"+19165550104", age:51, position:"goaltender", skill_tier_reported:"C1", skill_tier_assigned:null,  division_requested:"senior_c",  player_type:"primary", payment_status:"pending", status:"registered",     sandbagging_flag:false, jersey_size:"Goalie", years_experience:8,  committee_score_adjustment:0,  notes:"",                       returning_seasons:[2025], history_seasons:1, comms:["Payment reminder sent · May 20"] },
  { id:5,  first_name:"Paul",   last_name:"Nguyen",    email:"p.nguyen@email.com",    phone:"+19165550105", age:44, position:"center",     skill_tier_reported:"R1", skill_tier_assigned:null,  division_requested:"gold_open", player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:false, jersey_size:"M",      years_experience:10, committee_score_adjustment:0,  notes:"",                       returning_seasons:[2026], history_seasons:1, comms:[] },
  { id:6,  first_name:"Mike",   last_name:"Hartley",   email:"m.hartley@email.com",   phone:"+19165550106", age:49, position:"winger",     skill_tier_reported:"A2", skill_tier_assigned:null,  division_requested:"senior_c",  player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:true,  jersey_size:"L",      years_experience:22, committee_score_adjustment:0,  notes:"Prior div Gold Open",    returning_seasons:[2026,2025,2024], history_seasons:3, comms:[] },
  { id:7,  first_name:"Dave",   last_name:"Kowalski",  email:"d.kowalski@email.com",  phone:"+19165550107", age:47, position:"defenseman", skill_tier_reported:"B1", skill_tier_assigned:null,  division_requested:"senior_b",  player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:true,  jersey_size:"2XL",    years_experience:20, committee_score_adjustment:0,  notes:"",                       returning_seasons:[2026,2025], history_seasons:2, comms:[] },
  { id:8,  first_name:"Linda",  last_name:"Tran",      email:"l.tran@email.com",      phone:"+19165550108", age:53, position:"goaltender", skill_tier_reported:"R2", skill_tier_assigned:null,  division_requested:"45a",       player_type:"primary", payment_status:"paid",    status:"draft_eligible", sandbagging_flag:false, jersey_size:"Goalie", years_experience:15, committee_score_adjustment:0,  notes:"",                       returning_seasons:[2026,2025,2024], history_seasons:3, comms:[] },
  { id:9,  first_name:"Ray",    last_name:"Dominguez", email:"r.dominguez@email.com", phone:"+19165550109", age:55, position:"center",     skill_tier_reported:"C2", skill_tier_assigned:null,  division_requested:"senior_b",  player_type:"primary", payment_status:"pending", status:"registered",     sandbagging_flag:false, jersey_size:"L",      years_experience:6,  committee_score_adjustment:0,  notes:"",                       returning_seasons:[], history_seasons:0, comms:["Payment reminder sent · May 18"] },
  { id:10, first_name:"Karen",  last_name:"Osei",      email:"k.osei@email.com",      phone:"+19165550110", age:46, position:"winger",     skill_tier_reported:"B2", skill_tier_assigned:"B3",  division_requested:"gold_open", player_type:"primary", payment_status:"paid",    status:"approved",       sandbagging_flag:false, jersey_size:"S",      years_experience:17, committee_score_adjustment:1,  notes:"Committee override B2→B3", returning_seasons:[2026,2025,2024], history_seasons:3, comms:[] },
  { id:11, first_name:"Scott",  last_name:"Lemieux",   email:"s.lemieux@email.com",   phone:"+19165550111", age:50, position:"defenseman", skill_tier_reported:"R3", skill_tier_assigned:null,  division_requested:"senior_c",  player_type:"primary", payment_status:"paid",    status:"draft_eligible", sandbagging_flag:false, jersey_size:"XL",     years_experience:9,  committee_score_adjustment:0,  notes:"",                       returning_seasons:[2025], history_seasons:1, comms:[] },
  { id:13, first_name:"Pat",    last_name:"Returner",  email:"p.returner@email.com",  phone:"",             age:null, position:null, skill_tier_reported:"B2", skill_tier_assigned:null,  division_requested:"", last_played_division:"senior_b", last_played_year:2026, registered_this_season:false, player_type:"primary", payment_status:null, status:"returning", sandbagging_flag:false, jersey_size:"", years_experience:6, committee_score_adjustment:0, notes:"Created from historical import", returning_seasons:[2026,2025,2024], history_seasons:3, comms:[] },
  { id:12, first_name:"Amy",    last_name:"Buchanan",  email:"a.buchanan@email.com",  phone:"+19165550112", age:null, position:null,         skill_tier_reported:"R1", skill_tier_assigned:null,  division_requested:"gold_open", player_type:"sub",     payment_status:"waived",  status:"approved",       sandbagging_flag:false, jersey_size:"M",      years_experience:3,  committee_score_adjustment:0,  notes:"",                       returning_seasons:[], history_seasons:0, comms:[] },
];

const DIV_CAPS = { gold_open:30,"45a":24,senior_b:32,senior_c:24,womens:24 };
const DIVISION_LABEL = { gold_open:"Gold Open","45a":"45A",senior_b:"Senior B",senior_c:"Senior C",womens:"Womens" };
// Divisions, positions and tiers are labels, not alarms: one calm look, so red/amber/green only ever mean status.
const NEUTRAL_PILL = { bg:"#EEF0F4",color:"#2F3A4B",border:"#D5D9E2" };
const DIVISION_COLOR = { gold_open:NEUTRAL_PILL,"45a":NEUTRAL_PILL,senior_b:NEUTRAL_PILL,senior_c:NEUTRAL_PILL,womens:NEUTRAL_PILL };
const divColor = (k) => (k ? NEUTRAL_PILL : {});

const POSITION_LABEL = { defenseman:"Defense",center:"Center",winger:"Winger",goaltender:"Goalie" };
const POSITION_COLOR = {
  defenseman:NEUTRAL_PILL, center:NEUTRAL_PILL, winger:NEUTRAL_PILL,
  goaltender:{ bg:"#1a1a2e",color:"#D4A017",border:"#1a1a2e" },
};

const STATUS_COLOR = {
  returning:     { bg:"#EEF2FF",color:"#3730A3" },
  registered:    { bg:"#F3F4F6",color:"#374151" },
  approved:      { bg:"#E6F4EA",color:"#1E6B3A" },
  draft_eligible:{ bg:"#E0F0FF",color:"#1A4F8A" },
  assigned:      { bg:"#F0FDF4",color:"#166534" },
  withdrawn:     { bg:"#FEE2E2",color:"#991B1B" },
};
const STATUS_STEPS = ["registered","approved","draft_eligible","assigned","withdrawn"];
const PAYMENT_COLOR = {
  paid:    { bg:"#E6F4EA",color:"#1E6B3A" },
  pending: { bg:"#FEF3C7",color:"#92400E" },
  waived:  { bg:"#EDE9FE",color:"#4C1D95" },
  refunded:{ bg:"#FEE2E2",color:"#991B1B" },
};
const TIER_COLOR = (t) => {
  if(!t) return { bg:"#F3F4F6",color:"#4B5563" };
  const f=t[0];
  if(f==="A") return { bg:"#DBE4FF",color:"#1E3A8A" };
  if(f==="B") return { bg:"#E6EDFF",color:"#2B4A9A" };
  if(f==="C") return { bg:"#EEF2FF",color:"#3B5BA9" };
  return { bg:"#F3F4F6",color:"#4B5563" };
};

const TIERS = ["A1","A2","A3","B1","B2","B3","C1","C2","R1","R2","R3"];
const ALL_DIVISIONS = ["gold_open","45a","senior_b","senior_c","womens"];   // replaced in place by Settings (GET /players/divisions)
const DIV_REG = { order:ALL_DIVISIONS, labels:DIVISION_LABEL, caps:DIV_CAPS, formats:{}, info:{} };
const capOf = (div) => (DIV_CAPS[div] ?? 30);
const ALL_POSITIONS = ["defenseman","center","winger","goaltender"];
const ALL_STATUSES  = ["returning","registered","approved","draft_eligible","assigned","withdrawn"];
const ALL_PAYMENTS  = ["paid","pending","waived","refunded"];
const PAGE_SIZE = 50;
const VIEWS_KEY = "grsh_players_views_v1";
const CURRENT_YEAR = 2027;
// Attention-queue predicates (key → who is affected)
const QUEUE_FILTERS = {
  unpaid_on_team: (p)=>p.registered_this_season!==false&&["approved","draft_eligible","assigned"].includes(p.status)&&p.payment_status==="pending",
  incomplete:     needsInfo,
  age_mismatch:   (p)=>p.registered_this_season!==false&&!!ageBad(p),
  imported_only:  (p)=>p.registered_this_season!==false&&/historical import/i.test(p.notes||""),
  not_opened_7: (p,ctx)=>invitedNotOpened(p,ctx&&ctx.invites),
  unpaid_7:      (p)=>unpaidForDays(p),  sandbagging:    (p)=>!!p.sandbagging_flag,
  duplicates:     (p,ctx)=>ctx.dupIds.has(p.id),
};

// Smart search and the warning rules live in ../lib/playerSearch (tested), so the chip, filter, row icon and search always agree.

// Suggested NL queries — WOW 1
const NL_SUGGESTIONS = [
  "Gold Open wingers who haven't paid",
  "A tier players over 50",
  "approved but not draft eligible",
  "returning players Senior B",
  "all goalies",
  "sandbagging warnings",
];

// WOW 3: Duplicate detector
function detectDuplicates(players, dismissed=[]) {
  const pairs = [];
  const skip = new Set(dismissed);
  for (let i=0;i<players.length;i++) {
    for (let j=i+1;j<players.length;j++) {
      const a=players[i], b=players[j];
      if (skip.has(Math.min(a.id,b.id)+"-"+Math.max(a.id,b.id))) continue;
      const sameName  = a.first_name===b.first_name&&a.last_name===b.last_name;
      const sameAge   = a.age===b.age;
      const emailSim  = a.email.split("@")[0].replace(/\W/g,"").includes(b.email.split("@")[0].replace(/\W/g,"").slice(0,4));
      if (sameName&&sameAge) pairs.push([a.id,b.id,"Same name + age"]);
      else if (sameName&&emailSim) pairs.push([a.id,b.id,"Same name, similar email"]);
    }
  }
  return pairs;
}

// WOW 10: Offline queue
const offlineQueue = { items:[], add(item){this.items.push(item);}, flush(){const q=[...this.items];this.items=[];return q;} };

// ─── Sub-components ───────────────────────────────────────────────────────────
function Pill({ bg,color,border,children,small }) {
  return <span style={{ display:"inline-block",background:bg,color,
    border:`1px solid ${border||bg}`,fontSize:small?10:11,
    fontFamily:"'DM Mono',monospace",fontWeight:500,
    padding:small?"1px 6px":"2px 8px",borderRadius:99,whiteSpace:"nowrap" }}>
    {children}</span>;
}

// #5 Score spark bar
function ScoreBar({ score, min, max, label }) {
  const pct = max>min ? ((score-min)/(max-min))*100 : 50;
  const avg  = (min+max)/2;
  const col  = score>=avg?"#1a1a2e":"#5B6270";
  return (
    <div style={{ display:"flex",alignItems:"center",gap:6 }}>
      <div style={{ width:52,height:5,background:"#F0EEE8",borderRadius:99,overflow:"hidden",flexShrink:0,position:"relative" }}>
        <div style={{ position:"absolute",top:0,left:0,height:"100%",
          width:`${pct}%`,background:col,borderRadius:99,transition:"width .4s" }}/>
        <div style={{ position:"absolute",top:-2,left:"50%",
          width:1,height:9,background:"#D0CEC6" }}/>
      </div>
      <span style={{ fontFamily:"'Fraunces',serif",fontSize:13,fontWeight:700,
        color:col,whiteSpace:"nowrap" }} title={`Draft score ${score.toFixed(1)} = tier points + years of experience + committee adjustment. The bar compares this player with the pool (${min} to ${max}).`}>
        {score.toFixed(1)}
      </span>
    </div>
  );
}

// #6 Copy to clipboard button
function CopyBtn({ value, label }) {
  const [copied,setCopied]=useState(false);
  return (
    <button onClick={e=>{e.stopPropagation();navigator.clipboard?.writeText(value);setCopied(true);setTimeout(()=>setCopied(false),2000);}}
      style={{ background:"none",border:"none",cursor:"pointer",padding:"2px 4px",
        fontFamily:"'DM Mono',monospace",fontSize:11,
        color:copied?"#166534":"#5B6270",transition:"color .2s" }}
      title={`Copy ${label}`}>{copied?"✓":"⎘"}</button>
  );
}

// #7 Returning badge
function ReturningBadge({ seasons }) {
  if(!seasons||!seasons.length) return null;
  const n=seasons.length;
  const label=n>=4?"Y4+":n>=3?"Y3":n>=2?"Y2":"Y1";
  const bg=n>=4?"#1a1a2e":n>=3?"#3B1F5E":n>=2?"#1F4E3B":"#F6F5F0";
  const col=n>=4?"#D4A017":n>=3?"#C4AEED":n>=2?"#86EFAC":"#888";
  return <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,fontWeight:700,
    background:bg,color:col,padding:"1px 5px",borderRadius:3,marginLeft:4 }}
    title={`Returning: ${seasons.join(", ")}`}>{label}</span>;
}

// #21 History indicator
function HistoryDot({ seasons }) {
  if(!seasons) return null;
  return <span style={{ fontSize:11,cursor:"default" }}
    title={`${seasons} season${seasons!==1?"s":""} on record`}>📋</span>;
}

// Skeleton row
function SkeletonRow() {
  return <tr>{[200,80,80,60,80,40,70,80,90,32].map((w,i)=>(
    <td key={i} style={{ padding:"13px 12px" }}>
      <div style={{ width:w,height:11,borderRadius:4,
        background:"linear-gradient(90deg,#F0EEE8 25%,#E8E6DF 50%,#F0EEE8 75%)",
        backgroundSize:"400px 100%",animation:"shimmer 1.4s infinite" }}/>
    </td>))}
  </tr>;
}

// Status stepper
function StatusStepper({ value, onChange }) {
  const LABELS={registered:"Registered",approved:"Approved",draft_eligible:"Draft Eligible",assigned:"Assigned",withdrawn:"Withdrawn"};
  const idx=STATUS_STEPS.indexOf(value);
  return (
    <div style={{ display:"flex",alignItems:"center",gap:0,marginTop:8,overflowX:"auto" }}>
      {STATUS_STEPS.map((s,i)=>{
        const isActive=s===value, isPast=i<idx;
        const col=isActive?STATUS_COLOR[s]:{};
        return (
          <div key={s} style={{ display:"flex",alignItems:"center",flex:s==="withdrawn"?"none":1 }}>
            <div onClick={()=>onChange(s)} title={LABELS[s]} style={{
              fontFamily:"'DM Mono',monospace",fontSize:11,textTransform:"uppercase",
              letterSpacing:".05em",padding:"5px 10px",borderRadius:99,cursor:"pointer",
              whiteSpace:"nowrap",
              background:isActive?col.bg:isPast?"#F0FDF4":"#F6F5F0",
              color:isActive?col.color:isPast?"#166534":"#5B6270",
              border:`1px solid ${isActive?col.color:isPast?"#BBF7D0":"#E8E6DF"}`,
              fontWeight:isActive?600:400,
            }}>{isPast&&!isActive?"✓ ":""}{LABELS[s]}</div>
            {i<STATUS_STEPS.length-1&&<div style={{ height:1,flex:1,minWidth:8,background:isPast?"#BBF7D0":"#E8E6DF" }}/>}
          </div>
        );
      })}
    </div>
  );
}

// Tier scale
function TierScale({ value, onChange }) {
  const groups=[["A1","A2","A3"],["B1","B2","B3"],["C1","C2"],["R1","R2","R3"]];
  return (
    <div style={{ display:"flex",flexDirection:"column",gap:6,marginTop:8 }}>
      {groups.map(group=>(
        <div key={group[0][0]} style={{ display:"flex",gap:4,alignItems:"center" }}>
          <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",width:12,textAlign:"center" }}>{group[0][0]}</span>
          {group.map(t=>{
            const tc=TIER_COLOR(t),active=value===t;
            return <button key={t} onClick={()=>onChange(t)} style={{
              fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:active?700:400,
              padding:"4px 10px",borderRadius:6,cursor:"pointer",
              background:active?tc.bg:"#F6F5F0",color:active?tc.color:"#5B6270",
              border:`1px solid ${active?tc.color:"#E8E6DF"}`,transition:"all .12s" }}>{t}</button>;
          })}
        </div>
      ))}
    </div>
  );
}

// #30 Field help popover
function FieldHelp({ text }) {
  const [show,setShow]=useState(false);
  return (
    <span style={{ position:"relative",display:"inline-block",marginLeft:4 }}>
      <span onClick={e=>{e.stopPropagation();setShow(s=>!s)}}
        style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",cursor:"pointer",
          border:"1px solid #E8E6DF",borderRadius:"50%",padding:"0 4px" }}>?</span>
      {show&&<div style={{ position:"absolute",bottom:"120%",left:0,zIndex:100,
        background:"#1a1a2e",color:"#fff",borderRadius:8,padding:"10px 12px",
        fontFamily:"'DM Mono',monospace",fontSize:11,lineHeight:1.6,
        minWidth:220,maxWidth:280,boxShadow:"0 8px 24px rgba(0,0,0,.3)" }}>
        {text}
        <div style={{ position:"absolute",bottom:-5,left:8,width:10,height:10,
          background:"#1a1a2e",transform:"rotate(45deg)" }}/>
      </div>}
    </span>
  );
}

// #19 Registration pipeline bar
function PipelineBar({ players, onStageClick }) {
  const counts = useMemo(()=>{
    const c={registered:0,approved:0,draft_eligible:0,assigned:0};
    players.forEach(p=>{ if(c[p.status]!==undefined)c[p.status]++; });
    return c;
  },[players]);
  const stages=[
    {key:"registered",    label:"Registered",    color:"#6B7280"},
    {key:"approved",      label:"Approved",      color:"#1E6B3A"},
    {key:"draft_eligible",label:"Draft Eligible",color:"#1A4F8A"},
    {key:"assigned",      label:"Assigned",      color:"#166534"},
  ];
  if(!stages.some(s=>counts[s.key]>0)) return null;   // nothing at these stages (e.g. only returning players): no empty card
  const max=players.length;
  return (
    <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,
      padding:"10px 14px",marginBottom:8 }}>
      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
        textTransform:"uppercase",letterSpacing:".08em",marginBottom:10 }}>
        Registration pipeline
        {counts.approved>0&&counts.draft_eligible<counts.approved&&(
          <span style={{ marginLeft:10,color:"#92400E",fontWeight:500 }}>
            ⚠ {counts.approved-counts.draft_eligible} stuck at approved
          </span>
        )}
      </div>
      <div style={{ display:"flex",alignItems:"stretch",gap:0,height:36,borderRadius:8,overflow:"hidden" }}>
        {stages.map((st,i)=>{
          const w=max>0?(counts[st.key]/max)*100:0;
          if(!w) return null;
          return <div key={st.key} onClick={()=>onStageClick(st.key)}
            title={`${counts[st.key]} ${st.label} — click to filter`}
            style={{ flex:counts[st.key],background:st.color,cursor:"pointer",
              display:"flex",alignItems:"center",justifyContent:"center",
              minWidth:30,transition:"opacity .15s",position:"relative" }}
            onMouseEnter={e=>e.currentTarget.style.opacity=".8"}
            onMouseLeave={e=>e.currentTarget.style.opacity="1"}>
            <div style={{ textAlign:"center" }}>
              <div style={{ fontFamily:"'Fraunces',serif",fontSize:14,fontWeight:700,color:"#fff",lineHeight:1 }}>{counts[st.key]}</div>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"rgba(255,255,255,.7)" }}>{st.label}</div>
            </div>
          </div>;
        })}
      </div>
    </div>
  );
}

// WOW 4: Draft Preview
function DraftPreviewModal({ players, divisions, onClose }) {
  const [div,setDiv]=useState(divisions[0]||"gold_open");
  const divPlayers=players.filter(p=>p.division_requested===div)
    .sort((a,b)=>computeScore(b.skill_tier_reported,b.years_experience,b.committee_score_adjustment)
                -computeScore(a.skill_tier_reported,a.years_experience,a.committee_score_adjustment));
  const ROUND_SIZE=divPlayers.length>0?Math.ceil(divPlayers.length/4):1;
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:2000,
      display:"flex",alignItems:"center",justifyContent:"center",padding:"20px" }}>
      <div style={{ background:"#fff",borderRadius:16,width:"100%",maxWidth:680,
        maxHeight:"85vh",overflow:"hidden",boxShadow:"0 32px 80px rgba(0,0,0,.25)",
        display:"flex",flexDirection:"column" }}>
        <div style={{ padding:"18px 22px 14px",borderBottom:"1px solid #F0EEE8",
          display:"flex",justifyContent:"space-between",alignItems:"center",
          background:"#1a1a2e" }}>
          <div>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#D4A017",
              textTransform:"uppercase",letterSpacing:".1em",marginBottom:3 }}>Draft Preview Mode</div>
            <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:18,fontWeight:700,color:"#fff",margin:0 }}>
              Simulated Draft Order
            </h2>
          </div>
          <div style={{ display:"flex",gap:8,alignItems:"center" }}>
            <select value={div} onChange={e=>setDiv(e.target.value)}
              style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"rgba(255,255,255,.1)",
                border:"1px solid rgba(255,255,255,.2)",borderRadius:6,color:"#fff",
                padding:"5px 10px",outline:"none" }}>
              {divisions.map(d=><option key={d} value={d}>{DIVISION_LABEL[d]||d}</option>)}
            </select>
            <button onClick={onClose} style={{ background:"none",border:"none",
              color:"#D4A017",fontSize:16,cursor:"pointer" }}>✕</button>
          </div>
        </div>
        <div style={{ overflowY:"auto",flex:1,padding:"16px 22px" }}>
          {divPlayers.map((p,i)=>{
            const round=Math.floor(i/ROUND_SIZE)+1;
            const score=computeScore(p.skill_tier_reported,p.years_experience,p.committee_score_adjustment);
            const tc=TIER_COLOR(p.skill_tier_assigned||p.skill_tier_reported);
            const showRound=i===0||(i%ROUND_SIZE===0);
            return (
              <>
                {showRound&&<div key={`r${round}`} style={{ fontFamily:"'DM Mono',monospace",
                  fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".1em",
                  padding:"8px 0 4px",marginTop:i?12:0 }}>
                  Round {round}
                </div>}
                <div key={p.id} style={{ display:"flex",alignItems:"center",gap:10,
                  padding:"8px 10px",borderRadius:8,marginBottom:4,
                  background:i%2===0?"#FAFAF8":"#fff",border:"1px solid #F0EEE8" }}>
                  <span style={{ fontFamily:"'Fraunces',serif",fontSize:14,fontWeight:700,
                    color:"#5B6270",minWidth:28,textAlign:"center" }}>#{i+1}</span>
                  <div style={{ flex:1 }}>
                    <span style={{ fontFamily:"'Fraunces',serif",fontSize:13,fontWeight:600,color:"#1a1a2e" }}>
                      {p.first_name} {p.last_name}
                    </span>
                    <ReturningBadge seasons={p.returning_seasons} />
                    {p.sandbagging_flag&&<span style={{ marginLeft:6,fontSize:11 }}>⚠</span>}
                  </div>
                  <Pill {...tc} small>{p.skill_tier_assigned||p.skill_tier_reported}</Pill>
                  {p.position&&<Pill {...POSITION_COLOR[p.position]} small>{POSITION_LABEL[p.position]}</Pill>}
                  <span style={{ fontFamily:"'Fraunces',serif",fontSize:13,fontWeight:700,
                    color:"#1a1a2e",minWidth:36,textAlign:"right" }}>{score.toFixed(1)}</span>
                </div>
              </>
            );
          })}
          {divPlayers.length===0&&<p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",textAlign:"center",padding:"40px 0" }}>
            No players in {DIVISION_LABEL[div]||div}
          </p>}
        </div>
      </div>
    </div>
  );
}

// WOW 5: Duplicate detector modal — merge + dismiss are real actions
function DuplicateModal({ players, dismissed, onClose, onMerge, onDismiss }) {
  const dupes=useMemo(()=>detectDuplicates(players,dismissed),[players,dismissed]);
  const [keep,setKeep]=useState({});      // pairKey -> id to keep
  const [busy,setBusy]=useState(null);
  const [err,setErr]=useState({});
  const score=p=>(p.history_count||0)*10+(p.registered_this_season?5:0)+(p.last_played_year||0)/10000;
  const pairKey=(a,b)=>Math.min(a,b)+"-"+Math.max(a,b);
  const doMerge=async(a,b)=>{
    const k=pairKey(a.id,b.id);
    const keepId=keep[k]||(score(a)>=score(b)?a.id:b.id);
    const removeId=keepId===a.id?b.id:a.id;
    setBusy(k); setErr(e=>({...e,[k]:""}));
    const msg=await onMerge(keepId,removeId);
    setBusy(null);
    if(msg) setErr(e=>({...e,[k]:msg}));
  };
  const btn={ fontFamily:"'DM Mono',monospace",fontSize:12,padding:"5px 14px",borderRadius:6,cursor:"pointer" };
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:2000,
      display:"flex",alignItems:"center",justifyContent:"center",padding:"20px" }}>
      <div style={{ background:"#fff",borderRadius:14,maxWidth:560,width:"100%",
        boxShadow:"0 24px 60px rgba(0,0,0,.22)",overflow:"hidden" }}>
        <div style={{ padding:"18px 22px 14px",borderBottom:"1px solid #F0EEE8",
          display:"flex",justifyContent:"space-between" }}>
          <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:17,fontWeight:700,color:"#1a1a2e",margin:0 }}>
            Possible Duplicates
          </h2>
          <button onClick={onClose} style={{ background:"none",border:"none",fontSize:14,color:"#5B6270",cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:"16px 22px",maxHeight:"60vh",overflowY:"auto" }}>
          {dupes.length===0?(
            <div style={{ textAlign:"center",padding:"32px 0" }}>
              <div style={{ fontSize:28,marginBottom:8 }}>✅</div>
              <p style={{ fontFamily:"'Fraunces',serif",fontSize:16,fontWeight:700,color:"#166534",margin:"0 0 4px" }}>No duplicates found</p>
              <p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:0 }}>All player records appear unique.</p>
            </div>
          ):(<>
            <p style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",margin:"0 0 12px",lineHeight:1.5 }}>
              Same name does not always mean same person. Merge only when both records are the same human
              (e.g. two email addresses). Merging moves history, registrations and rosters onto the record you keep;
              it is refused automatically if both have a row for the same season.
            </p>
            {dupes.map(([aid,bid,reason])=>{
              const a=players.find(p=>p.id===aid),b=players.find(p=>p.id===bid);
              if(!a||!b) return null;
              const k=pairKey(aid,bid);
              const keepId=keep[k]||(score(a)>=score(b)?a.id:b.id);
              return (
                <div key={k} style={{ border:"1px solid #FDE68A",borderRadius:10,
                  padding:"12px 14px",marginBottom:10,background:"#FFFBEB" }}>
                  <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#92400E",
                    fontWeight:500,marginBottom:8 }}>⧉ {reason}</div>
                  <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
                    {[a,b].map(p=>(
                      <label key={p.id} style={{ background:"#fff",borderRadius:6,padding:"8px 10px",cursor:"pointer",
                        border:keepId===p.id?"2px solid #1a1a2e":"2px solid transparent",display:"block" }}>
                        <div style={{ display:"flex",alignItems:"center",gap:6,marginBottom:2 }}>
                          <input type="radio" name={"keep-"+k} checked={keepId===p.id}
                            onChange={()=>setKeep(x=>({...x,[k]:p.id}))}/>
                          <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:keepId===p.id?"#166534":"#5B6270" }}>
                            {keepId===p.id?"KEEP":"merge away"}</span>
                        </div>
                        <div style={{ fontFamily:"'Fraunces',serif",fontSize:13,fontWeight:700,color:"#1a1a2e" }}>
                          {p.first_name} {p.last_name}
                        </div>
                        <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",wordBreak:"break-all" }}>{p.email}</div>
                        <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>
                          {p.history_count||0} season{(p.history_count||0)!==1?"s":""} of history
                          {p.last_played_year?` · last ${p.last_played_year}`:""}
                          {p.registered_this_season?" · registered 2027":""}
                        </div>
                      </label>
                    ))}
                  </div>
                  {err[k]&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#991B1B",marginTop:8 }}>{err[k]}</div>}
                  <div style={{ display:"flex",gap:8,marginTop:10 }}>
                    <button disabled={busy===k} onClick={()=>doMerge(a,b)}
                      style={{ ...btn,background:"#1a1a2e",color:"#D4A017",border:"none",opacity:busy===k?.6:1 }}>
                      {busy===k?"Merging…":"Merge into selected"}</button>
                    <button disabled={busy===k} onClick={()=>onDismiss(aid,bid)}
                      style={{ ...btn,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#5B6270" }}>Not a duplicate</button>
                  </div>
                </div>
              );
            })}
          </>)}
        </div>
      </div>
    </div>
  );
}

// WOW 6: Batch email composer
function BatchEmailModal({ players, onClose, onSend }) {
  const [subject,setSubject]=useState("");
  const [body,setBody]=useState("");
  return (
    <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:2000,
      display:"flex",alignItems:"center",justifyContent:"center",padding:"20px" }}>
      <div style={{ background:"#fff",borderRadius:14,maxWidth:520,width:"100%",
        boxShadow:"0 24px 60px rgba(0,0,0,.22)",overflow:"hidden" }}>
        <div style={{ padding:"18px 22px 14px",borderBottom:"1px solid #F0EEE8",
          display:"flex",justifyContent:"space-between",background:"#1a1a2e" }}>
          <div>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#D4A017",
              textTransform:"uppercase",letterSpacing:".1em",marginBottom:3 }}>Batch Email</div>
            <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:17,fontWeight:700,color:"#fff",margin:0 }}>
              Email {players.length} player{players.length!==1?"s":""}
            </h2>
          </div>
          <button onClick={onClose} style={{ background:"none",border:"none",color:"#D4A017",fontSize:16,cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:"16px 22px" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            marginBottom:10 }}>
            To: {players.slice(0,4).map(p=>`${p.first_name} ${p.last_name}`).join(", ")}
            {players.length>4&&` + ${players.length-4} more`}
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={fL}>Subject</label>
            <input value={subject} onChange={e=>setSubject(e.target.value)}
              placeholder="Gold Rush 2027 — Payment reminder"
              style={inputS} />
          </div>
          <div style={{ marginBottom:16 }}>
            <label style={fL}>Message</label>
            <textarea value={body} onChange={e=>setBody(e.target.value)}
              rows={6} placeholder="Hi {first_name},\n\nThis is a reminder that…"
              style={{ ...inputS,resize:"vertical" }} />
          </div>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",marginBottom:14 }}>
            Nothing is sent from this page. This copies the addresses and opens a draft in your email app. Merge fields like {"{first_name}"} are not filled in.
          </div>
          <div style={{ display:"flex",gap:10 }}>
            <button onClick={onClose} style={{ flex:1,fontFamily:"'DM Mono',monospace",fontSize:12,
              background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#666",
              padding:"10px",borderRadius:8,cursor:"pointer" }}>Cancel</button>
            <button onClick={()=>onSend(subject,body)} disabled={!subject||!body}
              style={{ flex:2,fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,
                background:subject&&body?"#1a1a2e":"#ccc",color:"#D4A017",border:"none",
                padding:"10px",borderRadius:8,cursor:subject&&body?"pointer":"not-allowed" }}>
              Copy {players.length} address{players.length!==1?"es":""} and open draft
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// WOW 8: Player similarity
function SimilarPlayers({ player, allPlayers, navigate }) {
  const similar=useMemo(()=>{
    const myScore=computeScore(player.skill_tier_reported,player.years_experience,player.committee_score_adjustment);
    return allPlayers
      .filter(p=>p.id!==player.id&&p.division_requested===player.division_requested&&p.position===player.position)
      .sort((a,b)=>{
        const as=computeScore(a.skill_tier_reported,a.years_experience,a.committee_score_adjustment);
        const bs=computeScore(b.skill_tier_reported,b.years_experience,b.committee_score_adjustment);
        return Math.abs(as-myScore)-Math.abs(bs-myScore);
      }).slice(0,3);
  },[player,allPlayers]);
  if(!similar.length) return null;
  return (
    <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
        textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Similar players</div>
      {similar.map(p=>{
        const tc=TIER_COLOR(p.skill_tier_reported);
        const sc=computeScore(p.skill_tier_reported,p.years_experience,p.committee_score_adjustment);
        return (
          <div key={p.id} style={{ display:"flex",alignItems:"center",gap:8,
            padding:"6px 0",borderBottom:"1px solid #F9F8F4",cursor:"pointer" }}>
            <div style={{ width:24,height:24,borderRadius:"50%",background:"#1a1a2e",color:"#D4A017",
              display:"flex",alignItems:"center",justifyContent:"center",
              fontFamily:"'DM Mono',monospace",fontSize:11,fontWeight:500,flexShrink:0 }}>
              {p.first_name[0]}{p.last_name[0]}
            </div>
            <div style={{ flex:1,minWidth:0 }}>
              <span style={{ fontFamily:"'Fraunces',serif",fontSize:12,fontWeight:600,color:"#1a1a2e" }}>
                {p.first_name} {p.last_name}
              </span>
            </div>
            <Pill {...tc} small>{p.skill_tier_reported}</Pill>
            <span style={{ fontFamily:"'Fraunces',serif",fontSize:12,fontWeight:700,color:"#1a1a2e" }}>
              {sc.toFixed(1)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// #2 #3 Saved views + filter breadcrumbs
const DEFAULT_VIEWS = [
  { name:"Gold Open Unpaid",  filters:{ filterDiv:"gold_open",filterPayment:"pending" }},
  { name:"All Warnings",      filters:{ filterWarn:true }},
  { name:"Draft Eligible",    filters:{ filterStatus:"draft_eligible" }},
  { name:"Goalies",           filters:{ filterPos:"goaltender" }},
];


// ─── Renewal funnel helpers ───────────────────────────────────────────────────
// Stage of a returning player (someone with history) in the renewal funnel.
const RENEW_STAGES = [
  { k:"not_invited", label:"Not invited", color:"#6B7280" },
  { k:"invited",     label:"Invited",     color:"#1A4F8A" },
  { k:"opened",      label:"Opened",      color:"#7C3AED" },
  { k:"registered",  label:"Registered",  color:"#B45309" },
  { k:"paid",        label:"Paid",        color:"#166534" },
];
function renewStage(p,invites){
  if(!p.last_played_year) return null;                       // not part of the returning cohort
  if(p.registered_this_season!==false) return (p.payment_status==="paid"||p.payment_status==="waived")?"paid":"registered";
  const i=invites[p.id];
  if(!i) return "not_invited";
  return i.opened_at?"opened":"invited";
}

// Renewal invite composer
function RenewalInviteModal({ targets, settings, onClose, onSent }) {
  const [url,setUrl]=useState(settings?.registration_url||"");
  const [subject,setSubject]=useState(settings?.subject||"");
  const [body,setBody]=useState(settings?.body||"");
  const [sending,setSending]=useState(false);
  const [armed,setArmed]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState("");
  const sample=targets[0];
  const fill=(t)=>t.replace(/\{first_name\}/g,sample?.first_name||"Alex").replace(/\{season\}/g,CURRENT_YEAR).replace(/\{link\}/g,url?`${url}${url.includes("?")?"&":"?"}grsh_renew=…`:"[registration link]");
  const send=async()=>{
    setSending(true); setError("");
    try{
      const res=await fetch(`${API}/renewals/send`,{method:"POST",headers:{"Content-Type":"application/json","X-WP-Nonce":NONCE},
        body:JSON.stringify({player_ids:targets.map(t=>t.id),registration_url:url,subject,body})});
      const d=await res.json();
      if(!res.ok) setError(d?.error||d?.message||"Send failed."); else { setResult(d); onSent&&onSent(d); }
    }catch(e){ setError("Network error — nothing was confirmed sent. Check the Renewal funnel before retrying."); }
    setSending(false);
  };
  const lbl={ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginBottom:4,display:"block" };
  const inp={ fontFamily:"'DM Mono',monospace",fontSize:12,width:"100%",background:"#F6F5F0",border:"1px solid #E8E6DF",borderRadius:6,padding:"8px 10px",color:"#333",outline:"none",boxSizing:"border-box" };
  return (
    <div role="dialog" aria-modal="true" aria-label="Send renewal invites" style={{ position:"fixed",inset:0,background:"rgba(20,20,40,.45)",zIndex:100000,display:"flex",alignItems:"center",justifyContent:"center" }} onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} style={{ background:"#fff",borderRadius:14,width:620,maxWidth:"94vw",maxHeight:"90vh",overflowY:"auto",padding:22,boxShadow:"0 20px 60px rgba(0,0,0,.25)" }}>
        <div style={{ fontFamily:"'Fraunces',serif",fontSize:20,fontWeight:700,color:"#1a1a2e" }}>Invite {targets.length} returning player{targets.length!==1?"s":""} to register</div>
        <p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:"4px 0 14px" }}>Each player gets a personal link. Their name, email and phone are pre-filled on the registration form.</p>
        {result?(
          <div>
            <div style={{ background:"#E6F4EA",border:"1px solid #BBF7D0",borderRadius:8,padding:"10px 14px",fontFamily:"'DM Mono',monospace",fontSize:12,color:"#166534" }}>✓ Sent {result.sent} invite{result.sent!==1?"s":""}.</div>
            {result.skipped?.length>0&&<div style={{ marginTop:10,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#92400E" }}>Skipped {result.skipped.length}: {result.skipped.slice(0,6).map(x=>`${x.name} (${x.reason})`).join(", ")}{result.skipped.length>6?"…":""}</div>}
            {result.failed?.length>0&&<div style={{ marginTop:10,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B" }}>Mail failed for {result.failed.length}: {result.failed.slice(0,6).map(x=>x.name).join(", ")}. Check your site's email setup (SMTP plugin) before retrying.</div>}
            <div style={{ textAlign:"right",marginTop:16 }}><button onClick={onClose} style={{ ...pageBtn,background:"#1a1a2e",color:"#D4A017" }}>Done</button></div>
          </div>
        ):(
          <>
            <label style={lbl} htmlFor="rn-url">Registration page URL</label>
            <input id="rn-url" value={url} onChange={e=>setUrl(e.target.value)} placeholder="https://grsht.com/register/" style={{ ...inp,marginBottom:12 }}/>
            <label style={lbl} htmlFor="rn-subj">Subject</label>
            <input id="rn-subj" value={subject} onChange={e=>setSubject(e.target.value)} style={{ ...inp,marginBottom:12 }}/>
            <label style={lbl} htmlFor="rn-body">Message — keep {"{link}"}; {"{first_name}"} and {"{season}"} are filled in per player</label>
            <textarea id="rn-body" value={body} onChange={e=>setBody(e.target.value)} rows={9} style={{ ...inp,resize:"vertical",marginBottom:12 }}/>
            <div style={{ background:"#FAFAF8",border:"1px dashed #E8E6DF",borderRadius:8,padding:"10px 12px",fontFamily:"'DM Mono',monospace",fontSize:12,color:"#555",whiteSpace:"pre-wrap" }}>
              <div style={{ color:"#5B6270",fontSize:11,textTransform:"uppercase",marginBottom:4 }}>Preview for {sample?`${sample.first_name} ${sample.last_name}`:"—"}</div>
              <strong>{fill(subject)}</strong>{"\n\n"}{fill(body)}
            </div>
            {error&&<div role="alert" style={{ marginTop:10,background:"#FEE2E2",border:"1px solid #FCA5A5",borderRadius:8,padding:"8px 12px",fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B" }}>{error}</div>}
            {armed&&<div role="alert" style={{ marginTop:12,background:"#FEF2F2",border:"1px solid #FCA5A5",borderRadius:8,padding:"8px 12px",fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B" }}>This sends a real email to {targets.length} player{targets.length!==1?"s":""} and cannot be undone. Check the preview above, then confirm.</div>}            <div style={{ display:"flex",justifyContent:"flex-end",gap:8,marginTop:16 }}>
              <button onClick={onClose} style={pageBtn}>Cancel</button>
              <button onClick={armed?send:()=>setArmed(true)} disabled={sending||!targets.length} style={{ ...pageBtn,background:armed?"#991B1B":"#1a1a2e",color:armed?"#fff":"#D4A017",opacity:sending?0.6:1 }}>{sending?"Sending...":armed?`Yes, email ${targets.length} player${targets.length!==1?"s":""} now`:`Review and send ${targets.length}`}</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// Renewal funnel strip. Only what this page can know: who has registered and paid.
// "Invited" and "Opened" appear only once invites have been sent with this plugin's own tracked links.
// Emails sent from Constant Contact are invisible here.
function RenewalFunnel({ counts, total, active, onPick }) {
  const tracked=(counts.invited||0)+(counts.opened||0)>0;
  const stages=tracked
    ? RENEW_STAGES.map(s=>s.k==="not_invited"?{ ...s,label:"No tracked invite" }:s)
    : [{ ...RENEW_STAGES[0],label:"Not registered yet" },RENEW_STAGES[3],RENEW_STAGES[4]];
  return (
    <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:12,padding:"14px 16px",marginBottom:14 }}>
      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginBottom:10 }}>
        Renewal funnel {CURRENT_YEAR} · {total} returning players
      </div>
      <div style={{ display:"flex",height:8,borderRadius:99,overflow:"hidden",background:"#F0EEE8",marginBottom:10 }} aria-hidden="true">
        {stages.map(st=>counts[st.k]>0&&<div key={st.k} style={{ width:`${(counts[st.k]/Math.max(total,1))*100}%`,background:st.color,opacity:active&&active!==st.k?0.3:1 }}/>)}
      </div>
      <div style={{ display:"flex",gap:8,flexWrap:"wrap" }}>
        {stages.map(st=>(
          <button key={st.k} onClick={()=>onPick(active===st.k?"":st.k)} aria-pressed={active===st.k}
            style={{ display:"flex",alignItems:"center",gap:8,background:active===st.k?"#1a1a2e":"#fff",border:`1px solid ${active===st.k?"#1a1a2e":"#E8E6DF"}`,borderRadius:99,padding:"5px 14px",cursor:"pointer" }}>
            <span style={{ width:8,height:8,borderRadius:"50%",background:st.color }}/>
            <span style={{ fontFamily:"'Fraunces',serif",fontSize:16,fontWeight:700,color:active===st.k?"#D4A017":st.color,lineHeight:1 }}>{counts[st.k]||0}</span>
            <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:active===st.k?"#D4A017":"#5B6270",textTransform:"uppercase",letterSpacing:".06em" }}>{st.label}</span><span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:active===st.k?"#D4A017":"#5B6270" }}>{total>0?Math.round(((counts[st.k]||0)/total)*100):0}%</span>
          </button>
        ))}
      </div>
      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",marginTop:10 }}>
        {tracked?"Invited and Opened come from invites sent with this plugin's tracked links. Emails sent from Constant Contact are not tracked here."
                :"Emails sent from Constant Contact are not tracked here, so this shows who has registered, not who was emailed."}
      </div>
    </div>
  );
}

// Attention queue: what needs a human today, one click to the exact players
const SEV = { high:{ bg:"#FEF2F2",bd:"#FCA5A5",fg:"#991B1B",dot:"#DC2626" }, med:{ bg:"#FFFBEB",bd:"#FDE68A",fg:"#92400E",dot:"#D97706" }, info:{ bg:"#EFF6FF",bd:"#BFDBFE",fg:"#1E40AF",dot:"#2563EB" } };
function AttentionQueue({ items, activeKey, onAction, onClear, open, setOpen }) {
  return (
    <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:12,marginBottom:14,overflow:"hidden" }}>
      <button onClick={()=>setOpen(o=>!o)} aria-expanded={open}
        style={{ width:"100%",display:"flex",justifyContent:"space-between",alignItems:"center",background:"transparent",border:"none",padding:"12px 16px",cursor:"pointer" }}>
        <span style={{ fontFamily:"'Fraunces',serif",fontSize:15,fontWeight:700,color:"#1a1a2e" }}>
          Needs attention {items.length>0&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#FEE2E2",color:"#991B1B",padding:"1px 9px",borderRadius:99,marginLeft:6 }}>{items.length}</span>}
        </span>
        <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270" }}>{open?"Hide ▲":"Show ▼"}</span>
      </button>
      {open&&(
        <div style={{ padding:"0 16px 14px",display:"flex",flexDirection:"column",gap:6 }}>
          {items.length===0&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#166534",background:"#E6F4EA",borderRadius:8,padding:"10px 14px" }}>✓ All clear — nothing needs a decision right now.</div>}
          {items.map(it=>{
            const c=SEV[it.sev]||SEV.info; const on=activeKey===it.key;
            return (
              <div key={it.key} style={{ display:"flex",alignItems:"center",gap:10,background:c.bg,border:`1px solid ${on?c.fg:c.bd}`,borderRadius:8,padding:"8px 12px" }}>
                <span style={{ width:8,height:8,borderRadius:"50%",background:c.dot,flexShrink:0 }}/>
                <span style={{ flex:1,fontFamily:"'DM Mono',monospace",fontSize:12,color:c.fg }}><strong>{it.count}</strong> {it.text}</span>
                {on
                  ? <button onClick={onClear} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:`1px solid ${c.fg}`,color:c.fg,padding:"4px 10px",borderRadius:6,cursor:"pointer" }}>Clear ✕</button>
                  : <button onClick={()=>onAction(it)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:`1px solid ${c.bd}`,color:c.fg,padding:"4px 10px",borderRadius:6,cursor:"pointer" }}>{it.cta||"Show"} →</button>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// Division balance meter: what does this tier/division choice do to the division?
function BalanceMeter({ player, tier, allPlayers }) {
  const div=player.division_assigned||player.division_requested;
  if(!div||player.registered_this_season===false||!allPlayers?.length) return null;
  const inDiv=(p)=>(p.division_assigned||p.division_requested)===div&&p.registered_this_season!==false;
  const mates=allPlayers.filter(p=>p.id!==player.id&&inDiv(p));
  const mateScores=mates.map(p=>computeScore(p.skill_tier_assigned||p.skill_tier_reported,p.years_experience,p.committee_score_adjustment));
  const savedTier=player.skill_tier_assigned||player.skill_tier_reported;
  const mine=(t)=>computeScore(t||savedTier,player.years_experience,player.committee_score_adjustment);
  const avg=(a)=>a.length?a.reduce((x,y)=>x+y,0)/a.length:0;
  const before=avg([...mateScores,mine(savedTier)]);
  const myScore=mine(tier);
  const after=avg([...mateScores,myScore]);
  const delta=after-before;
  const rank=[...mateScores,myScore].sort((a,b)=>b-a).indexOf(myScore)+1;
  const count=mates.length+1;
  const cap=capOf(div);
  const goalies=mates.filter(p=>p.position==="goaltender").length+(player.position==="goaltender"?1:0);
  const letters=["A","B","C","R"];
  const dist=letters.map(L=>({L,n:mates.filter(p=>(p.skill_tier_assigned||p.skill_tier_reported||"")[0]===L).length+(((tier||savedTier||"")[0]===L)?1:0)}));
  const maxN=Math.max(1,...dist.map(d=>d.n));
  const mono={ fontFamily:"'DM Mono',monospace" };
  return (
    <div style={{ background:"#FAFAF8",border:"1px solid #E8E6DF",borderRadius:10,padding:"10px 12px",marginBottom:12 }}>
      <div style={{ ...mono,fontSize:11,color:"#5B6270",textTransform:"uppercase",marginBottom:6 }}>Division balance · {DIVISION_LABEL[div]||div}</div>
      <div style={{ display:"flex",alignItems:"center",gap:8,marginBottom:8 }}>
        <div style={{ flex:1,height:6,background:"#E8E6DF",borderRadius:99,overflow:"hidden" }}>
          <div style={{ width:`${Math.min(100,(count/cap)*100)}%`,height:"100%",background:count>cap?"#DC2626":count/cap>0.85?"#D97706":"#166534" }}/>
        </div>
        <span style={{ ...mono,fontSize:12,color:count>cap?"#991B1B":"#555" }}>{count}/{cap}</span>
      </div>
      <div style={{ display:"flex",gap:14,flexWrap:"wrap",marginBottom:8 }}>
        <div>
          <div style={{ ...mono,fontSize:11,color:"#5B6270" }}>AVG SCORE</div>
          <div style={{ ...mono,fontSize:12,color:"#1a1a2e" }}>{before.toFixed(1)} → <strong>{after.toFixed(1)}</strong>
            {Math.abs(delta)>=0.05&&<span style={{ color:delta>0?"#166534":"#991B1B",marginLeft:4 }}>{delta>0?"▲":"▼"}{Math.abs(delta).toFixed(1)}</span>}
          </div>
        </div>
        <div>
          <div style={{ ...mono,fontSize:11,color:"#5B6270" }}>RANK IN DIVISION</div>
          <div style={{ ...mono,fontSize:12,color:"#1a1a2e" }}>#{rank} of {count}</div>
        </div>
        <div>
          <div style={{ ...mono,fontSize:11,color:"#5B6270" }}>GOALIES</div>
          <div style={{ ...mono,fontSize:12,color:goalies===0?"#991B1B":"#1a1a2e" }}>{goalies}{goalies===0&&" — none yet"}</div>
        </div>
      </div>
      <div style={{ display:"flex",alignItems:"flex-end",gap:6,height:34 }} aria-label="Skill tier mix">
        {dist.map(d=>(
          <div key={d.L} style={{ flex:1,textAlign:"center" }}>
            <div style={{ height:Math.max(2,(d.n/maxN)*22),background:(tier||savedTier||"")[0]===d.L?"#1a1a2e":"#CBD5E1",borderRadius:3,marginBottom:2 }}/>
            <div style={{ ...mono,fontSize:11,color:"#5B6270" }}>{d.L}{d.n}</div>
          </div>
        ))}
      </div>
      {mates.length===0&&<div style={{ ...mono,fontSize:11,color:"#5B6270",marginTop:6 }}>Only registrant in this division so far.</div>}
    </div>
  );
}

// Player drawer

// ─── Remove player (admin) ────────────────────────────────────────────────────
const apiJson=async(path,opts={})=>{
  const res=await fetch(`${API}${path}`,{...opts,headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json",...(opts.headers||{})}});
  const d=await res.json().catch(()=>({}));
  return { ok:res.ok, status:res.status, d };
};
const MODAL_BTN={ fontFamily:"'DM Mono',monospace",fontSize:12,padding:"9px 16px",borderRadius:8,cursor:"pointer" };

function RemovePlayerModal({ player, onClose, onDone }) {
  const [impact,setImpact]=useState(null);
  const [loadErr,setLoadErr]=useState("");
  const [typed,setTyped]=useState("");
  const [busy,setBusy]=useState(false);
  const [err,setErr]=useState("");
  useEffect(()=>{
    let live=true;
    apiJson(`/players/${player.id}/removal-impact`).then(({ok,status,d})=>{
      if(!live) return;
      if(!ok) setLoadErr(status===403?"Only an administrator can remove players.":(d?.error||d?.message||"Could not check what removal would touch."));
      else setImpact(d);
    }).catch(()=>live&&setLoadErr("Network error — nothing was changed."));
    return ()=>{ live=false; };
  },[player.id]);
  const go=async()=>{
    setBusy(true); setErr("");
    try{
      const {ok,d}=await apiJson(`/players/${player.id}/remove`,{method:"POST",body:JSON.stringify({confirm:"DELETE"})});
      if(!ok){ setErr(d?.error||d?.message||"Removal failed. Nothing was changed."); setBusy(false); return; }
      onDone(d);
    }catch{ setErr("Network error — nothing was changed."); setBusy(false); }
  };
  const row={ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#444",lineHeight:1.55,margin:"4px 0" };
  const canGo=impact&&impact.can_remove&&!(impact.blockers||[]).length&&typed==="DELETE"&&!busy;
  return (
    <div role="dialog" aria-modal="true" aria-label="Remove player" style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:2100,display:"flex",alignItems:"center",justifyContent:"center",padding:20 }}>
      <div style={{ background:"#fff",borderRadius:14,maxWidth:520,width:"100%",boxShadow:"0 24px 60px rgba(0,0,0,.22)",overflow:"hidden" }}>
        <div style={{ padding:"18px 22px 14px",borderBottom:"1px solid #F0EEE8",display:"flex",justifyContent:"space-between" }}>
          <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:17,fontWeight:700,color:"#991B1B",margin:0 }}>Remove {player.first_name} {player.last_name} from 2027?</h2>
          <button onClick={onClose} aria-label="Close" style={{ background:"none",border:"none",fontSize:14,color:"#5B6270",cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:"16px 22px",maxHeight:"60vh",overflowY:"auto" }}>
          {loadErr?<p style={{ ...row,color:"#991B1B" }}>{loadErr}</p>
           :!impact?<p style={row}>Checking what this would touch…</p>:(<>
            <p style={{ ...row,color:"#5B6270" }}>{impact.email}{impact.division?` · ${impact.division}`:""}</p>
            {(impact.blockers||[]).map((b,i)=><p key={i} style={{ ...row,background:"#FEF2F2",border:"1px solid #FCA5A5",color:"#991B1B",padding:"8px 10px",borderRadius:8 }}>⛔ {b}</p>)}
            {!impact.can_remove&&!(impact.blockers||[]).length&&<p style={{ ...row,color:"#92400E" }}>This player has no 2027 registration, so there is nothing to remove.</p>}
            {impact.can_remove&&(<>
              <p style={{ ...row,fontWeight:600,marginTop:10 }}>This will remove:</p>
              <ul style={{ ...row,margin:"0 0 6px 18px",padding:0 }}>
                {impact.has_registration&&<li>their 2027 registration{impact.payment_status?` (${impact.payment_status})`:""}</li>}
                {(impact.roster_spots||[]).map((t,i)=><li key={i}>their spot on {t}</li>)}
                {impact.sub_requests>0&&<li>{impact.sub_requests} sub request{impact.sub_requests===1?"":"s"}</li>}
                {impact.delete_player&&<li>the player record itself (nothing else uses it)</li>}
              </ul>
              {!impact.delete_player&&<p style={row}>The player record is <b>kept</b> because they {(impact.keep_reasons||[]).join(", ")}.</p>}
              {(impact.warnings||[]).map((w,i)=><p key={i} style={{ ...row,color:"#92400E" }}>⚠ {w}</p>)}
              <p style={{ ...row,color:"#666" }}>A copy is saved, so you can undo this. The team itself is not changed.</p>
              <label style={{ ...row,display:"block",marginTop:12 }}>Type <b>DELETE</b> to confirm
                <input value={typed} onChange={e=>setTyped(e.target.value)} autoFocus autoComplete="off"
                  style={{ display:"block",width:"100%",boxSizing:"border-box",marginTop:6,padding:"9px 10px",border:"1px solid #E8E6DF",borderRadius:8,fontFamily:"'DM Mono',monospace",fontSize:13 }}/>
              </label>
            </>)}
            {err&&<p style={{ ...row,color:"#991B1B" }}>{err}</p>}
          </>)}
        </div>
        <div style={{ display:"flex",gap:10,justifyContent:"flex-end",padding:"12px 22px 18px",borderTop:"1px solid #F0EEE8" }}>
          <button onClick={onClose} style={{ ...MODAL_BTN,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#666" }}>Cancel</button>
          <button onClick={go} disabled={!canGo} style={{ ...MODAL_BTN,background:"#991B1B",border:"none",color:"#fff",fontWeight:600,opacity:canGo?1:0.4,cursor:canGo?"pointer":"not-allowed" }}>{busy?"Removing…":"Remove player"}</button>
        </div>
      </div>
    </div>
  );
}

function RemovedModal({ onClose, onRestored }) {
  const [rows,setRows]=useState(null);
  const [busy,setBusy]=useState(null);
  const [err,setErr]=useState("");
  const load=()=>apiJson("/players/removed").then(({ok,d})=>setRows(ok&&Array.isArray(d)?d:[])).catch(()=>setRows([]));
  useEffect(()=>{ load(); },[]);
  const restore=async(id)=>{
    setBusy(id); setErr("");
    try{
      const {ok,d}=await apiJson(`/players/removed/${id}/restore`,{method:"POST"});
      if(!ok){ setErr(d?.error||d?.message||"Restore failed."); setBusy(null); return; }
      onRestored(d); await load();
    }catch{ setErr("Network error — nothing was changed."); }
    setBusy(null);
  };
  return (
    <div role="dialog" aria-modal="true" aria-label="Recently removed players" style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.5)",zIndex:2100,display:"flex",alignItems:"center",justifyContent:"center",padding:20 }}>
      <div style={{ background:"#fff",borderRadius:14,maxWidth:520,width:"100%",boxShadow:"0 24px 60px rgba(0,0,0,.22)",overflow:"hidden" }}>
        <div style={{ padding:"18px 22px 14px",borderBottom:"1px solid #F0EEE8",display:"flex",justifyContent:"space-between" }}>
          <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:17,fontWeight:700,color:"#1a1a2e",margin:0 }}>Recently removed</h2>
          <button onClick={onClose} aria-label="Close" style={{ background:"none",border:"none",fontSize:14,color:"#5B6270",cursor:"pointer" }}>✕</button>
        </div>
        <div style={{ padding:"12px 22px",maxHeight:"60vh",overflowY:"auto" }}>
          {rows===null?<p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270" }}>Loading…</p>
           :rows.length===0?<p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270" }}>Nothing has been removed.</p>
           :rows.map(x=>(
            <div key={x.log_id} style={{ display:"flex",alignItems:"center",gap:10,padding:"9px 0",borderBottom:"1px solid #F3F2ED" }}>
              <div style={{ flex:1,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#333" }}>
                <b>{x.name}</b><div style={{ fontSize:11,color:"#5B6270" }}>removed by {x.removed_by||"admin"} · {x.removed_at}</div>
              </div>
              <button onClick={()=>restore(x.log_id)} disabled={busy===x.log_id} style={{ ...MODAL_BTN,padding:"5px 12px",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e" }}>{busy===x.log_id?"Restoring…":"↩ Restore"}</button>
            </div>))}
          {err&&<p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B" }}>{err}</p>}
        </div>
      </div>
    </div>
  );
}

// Lets an admin type in what the importer could not fill (historical imports, or entries imported before the age fix).
// Only shows the fields that are blank. Subs are never asked for a position: the form hides it for them.
const FIX_DIVISIONS = ["gold_open","45a","senior_b","senior_c","womens"];
function FillMissingInfo({ player, onFix }) {
  const needAge = player.registered_this_season!==false && !player.age;
  const needDiv = !player.division_requested;
  const isSubP = player.player_type==="sub";
  const needPos = positionsOf(player).length===0;   // subs can be given one too; it is optional for them
  const [age,setAge]=useState("");
  const [div,setDiv]=useState("");
  const [pos,setPos]=useState("");
  const [busy,setBusy]=useState(false);
  if(!onFix || (!needAge&&!needDiv&&!needPos)) return null;
  const patch={};
  if(needAge&&age!=="") patch.age=Number(age);
  if(needDiv&&div) patch.division_requested=div;
  if(needPos&&pos) patch.position=pos;
  const ageOk = patch.age===undefined || (Number.isInteger(patch.age)&&patch.age>=10&&patch.age<=110);
  const canSave = Object.keys(patch).length>0 && ageOk && !busy;
  const lab={ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3,display:"block" };
  const inp={ fontFamily:"'DM Mono',monospace",fontSize:13,border:"1px solid #E8E6DF",borderRadius:6,padding:"6px 8px",width:"100%",boxSizing:"border-box",background:"#fff" };
  const save=async()=>{ setBusy(true); const ok=await onFix(player,patch); setBusy(false); if(ok){ setAge(""); setDiv(""); setPos(""); } };
  return (
    <div style={{ padding:"12px 18px",borderBottom:"1px solid #F0EEE8",background:"#FAFAF8" }} data-testid="fill-missing-info">
      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Fill in missing info</div>
      <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
        {needAge&&<label><span style={lab}>Age</span>
          <input type="number" min="10" max="110" value={age} onChange={e=>setAge(e.target.value)} style={inp} aria-label="Age" aria-invalid={!ageOk} /></label>}
        {needDiv&&<label><span style={lab}>Division</span>
          <select value={div} onChange={e=>setDiv(e.target.value)} style={inp} aria-label="Division"><option value="">Choose…</option>
            {FIX_DIVISIONS.map(d=><option key={d} value={d}>{DIVISION_LABEL[d]}</option>)}</select></label>}
        {needPos&&<label><span style={lab}>Position{isSubP?" (optional)":""}</span>
          <select value={pos} onChange={e=>setPos(e.target.value)} style={inp} aria-label="Position"><option value="">Choose…</option>
            {ALL_POSITIONS.map(x=><option key={x} value={x}>{POSITION_LABEL[x]}</option>)}</select></label>}
      </div>
      {!ageOk&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B",marginTop:6 }}>Age must be a whole number from 10 to 110.</div>}
      <button type="button" onClick={save} disabled={!canSave} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,marginTop:10,padding:"6px 14px",borderRadius:6,border:"1px solid #1a1a2e",background:canSave?"#1a1a2e":"#E8E6DF",color:canSave?"#fff":"#5B6270",cursor:canSave?"pointer":"not-allowed" }}>{busy?"Saving…":"Save"}</button>
    </div>
  );
}

function PlayerDrawer({ player, onClose, onSave, allPlayers, onRemove, invite, onFixInfo }) {
  const [tier,   setTier]   = useState(player.skill_tier_assigned||player.skill_tier_reported||"");
  const [notes,  setNotes]  = useState(player.notes||"");
  const [status, setStatus] = useState(player.status||"registered");
  const [isDirty,setIsDirty]= useState(false);
  const [showComms,setShowComms]=useState(false);
  const [undoTier,setUndoTier]=useState(null);
  const markDirty=(fn)=>(...args)=>{fn(...args);setIsDirty(true);};
  const score=computeScore(player.skill_tier_reported,player.years_experience,player.committee_score_adjustment);
  const initials=`${player.first_name[0]}${player.last_name[0]}`;
  const tc=TIER_COLOR(tier);
  const missingFields=[(positionsOf(player).length===0&&player.player_type!=="sub")&&"Position",!player.division_requested&&"Division",(player.registered_this_season!==false&&!player.payment_status)&&"Payment",(player.registered_this_season!==false&&!player.age)&&"Age"].filter(Boolean);
  const handleClose=()=>{ if(isDirty&&!window.confirm("Discard unsaved changes?")) return; onClose(); };
  const handleSave=()=>{ onSave({...player,skill_tier_assigned:tier,notes,status}); setIsDirty(false); };
  const handleTierChange=(t)=>{ setUndoTier(tier); markDirty(setTier)(t); };
  const handleUndoTier=()=>{ if(undoTier){setTier(undoTier);setUndoTier(null); }};

  return (
    <div style={{ display:"flex",flexDirection:"column",height:"100%",minHeight:0 }}>
      {/* Header */}
      <div style={{ display:"flex",alignItems:"center",gap:10,
        padding:"14px 18px",borderBottom:"1px solid #F0EEE8",flexShrink:0 }}>
        <div style={{ width:32,height:32,borderRadius:"50%",background:"#1a1a2e",color:"#D4A017",
          display:"flex",alignItems:"center",justifyContent:"center",
          fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,flexShrink:0 }}>{initials}</div>
        <div style={{ flex:1,minWidth:0 }}>
          <div style={{ display:"flex",alignItems:"center",gap:6,flexWrap:"wrap" }}>
            <span style={{ fontFamily:"'Fraunces',serif",fontSize:15,fontWeight:700,color:"#1a1a2e" }}>
              {player.first_name} {player.last_name}
            </span>
            <ReturningBadge seasons={player.returning_seasons} />
            <Pill {...tc} small>{tier||player.skill_tier_reported}</Pill>
            <span style={{ fontFamily:"'DM Mono',monospace",fontSize:13,fontWeight:700,
              background:"#1a1a2e",color:"#D4A017",padding:"2px 8px",borderRadius:6 }}>
              {score.toFixed(1)}
            </span>
          </div>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",marginTop:2,display:"flex",alignItems:"center",gap:4 }}>
            {player.email}
            <CopyBtn value={player.email} label="email" />
            {player.phone&&<><span>·</span><span>{player.phone}</span><CopyBtn value={player.phone} label="phone" /></>}
          </div>
        </div>
        {isDirty&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#92400E",
          background:"#FEF3C7",border:"1px solid #FDE68A",padding:"2px 8px",borderRadius:99 }}>● Unsaved</span>}
        <button style={{ background:"none",border:"none",fontSize:14,color:"#5B6270",cursor:"pointer" }} onClick={handleClose}>✕</button>
      </div>

      {player.sandbagging_flag&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,
        background:"#FFFBEB",borderBottom:"1px solid #FDE68A",color:"#92400E",padding:"7px 18px",fontWeight:500 }}>
        ⚠ Sandbagging review — tier vs division mismatch.</div>}
      {missingFields.length>0&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,
        background:"#FFF7ED",borderBottom:"1px solid #FED7AA",color:"#C2410C",padding:"7px 18px" }}>
        ⚠ Incomplete: {missingFields.join(", ")}</div>}
      <FillMissingInfo key={player.id} player={player} onFix={onFixInfo} />

      <div style={{ flex:1,overflowY:"auto",minHeight:0 }}>
        {/* Score */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Draft score</div>
          <div style={{ display:"flex",alignItems:"baseline",gap:10 }}>
            <span style={{ fontFamily:"'Fraunces',serif",fontSize:36,fontWeight:700,color:"#1a1a2e",lineHeight:1 }}>
              {score.toFixed(1)}
            </span>
            <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>
              {player.skill_tier_reported} ({computeScore(player.skill_tier_reported,0,0)})
              {" + "}{Math.round(Math.min(player.years_experience||0,60)/5*10)/10} yrs
              {(player.committee_score_adjustment||0)!==0&&` + ${player.committee_score_adjustment} adj`}
            </span>
          </div>
        </div>

        {/* Player info */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Player info</div>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
            {[player.age&&["Age",player.age],player.jersey_size&&["Jersey",player.jersey_size],player.player_type&&["Type",player.player_type],player.years_experience&&["Experience",`${player.years_experience} yrs`]].filter(Boolean).map(([k,v])=>(
              <div key={k}>
                <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3 }}>{k}</div>
                <div style={{ fontFamily:"'Fraunces',serif",fontSize:14,color:"#1a1a2e",fontWeight:600 }}>{v}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Hockey */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Hockey</div>
          <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10 }}>
            {player.skill_tier_reported&&<div>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3 }}>Self-reported tier</div>
              <Pill {...TIER_COLOR(player.skill_tier_reported)}>{player.skill_tier_reported}</Pill>
            </div>}
            {positionsOf(player).length>0&&<div>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3 }}>Position</div>
              <div style={{ display:"flex",gap:4,flexWrap:"wrap" }}>{positionsOf(player).map(x=><Pill key={x} {...POSITION_COLOR[x]}>{POSITION_LABEL[x]}</Pill>)}</div>
            </div>}
            {player.division_requested&&<div>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3 }}>Division</div>
              <Pill {...divColor(player.division_requested)}>{DIVISION_LABEL[player.division_requested]||player.division_requested}</Pill>
            </div>}
            {player.payment_status&&<div>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".06em",marginBottom:3 }}>Payment</div>
              <Pill {...(PAYMENT_COLOR[player.payment_status]||{})}>{player.payment_status}</Pill>
            </div>}
          </div>
        </div>

        {/* Committee overrides */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>
            Committee overrides
            <FieldHelp text="Tier override replaces the player's self-reported tier for draft scoring. A1=highest skill, R3=lowest. Use when history data contradicts the self-reported tier." />
          </div>
          <div style={{ marginBottom:12 }}>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",marginBottom:4 }}>Skill tier override</div>
            <TierScale value={tier} onChange={handleTierChange} />
            {undoTier&&<button onClick={handleUndoTier} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#FEF3C7",border:"1px solid #FDE68A",color:"#92400E",padding:"3px 10px",borderRadius:6,cursor:"pointer",marginTop:6 }}>↩ Undo tier change</button>}
          </div>
          <BalanceMeter player={player} tier={tier} allPlayers={allPlayers}/>
          <div style={{ marginBottom:12 }}>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",marginBottom:4 }}>Workflow status</div>
            <StatusStepper value={status} onChange={markDirty(setStatus)} />
          </div>
          <div>
            <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase" }}>
                Committee notes {player.notes&&"📝"}
              </div>
            </div>
            <textarea value={notes} onChange={e=>{setNotes(e.target.value);setIsDirty(true);}}
              rows={3} placeholder="Add internal notes…"
              style={{ fontFamily:"'DM Mono',monospace",fontSize:12,width:"100%",background:"#F6F5F0",
                border:"1px solid #E8E6DF",borderRadius:6,padding:"8px 10px",color:"#333",
                outline:"none",resize:"vertical",boxSizing:"border-box" }}/>
          </div>
        </div>

        {/* Activity timeline: only dates the system actually stored */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em" }}>Activity</div>
            {player.email&&<a href={`mailto:${player.email}`} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#1a1a2e" }}>✉ Email</a>}
          </div>
          {(()=>{
            const ev=playerTimeline(player,invite);
            const dot={ invite:"#2563EB",register:"#166534",import:"#7C3AED",pay:"#92400E" };
            const seasons=player.history_count||0;
            return (<>
              {ev.length===0&&<p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:"0 0 6px" }}>No dated activity on record yet.</p>}
              {ev.map((e,i)=>(
                <div key={i} style={{ display:"flex",gap:8,alignItems:"flex-start",padding:"3px 0" }}>
                  <span style={{ width:7,height:7,borderRadius:"50%",background:dot[e.kind]||"#5B6270",flexShrink:0,marginTop:5 }}/>
                  <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e" }}>{e.when?e.when.toLocaleDateString([],{month:"short",day:"numeric",year:"numeric"}):"Date not stored"} · {e.label}{e.detail&&<span style={{ color:"#5B6270" }}> ({e.detail})</span>}</span>
                </div>
              ))}
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",marginTop:6 }}>{seasons>0?`${seasons} past season${seasons!==1?"s":""} on record${player.last_played_year?`, last played ${player.last_played_year}`:""}.`:"No past seasons on record."}</div>
            </>);
          })()}
        </div>

        {/* #12 Communication log */}
        <div style={{ padding:"14px 18px",borderBottom:"1px solid #F0EEE8" }}>
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
              textTransform:"uppercase",letterSpacing:".08em" }}>Communications</div>
            <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,
              background:player.comms?.length?"#E6F4EA":"#F6F5F0",
              color:player.comms?.length?"#1E6B3A":"#5B6270",
              padding:"1px 8px",borderRadius:99 }}>{player.comms?.length||0}</span>
          </div>
          {player.comms?.length>0 ? player.comms.map((c,i)=>(
            <div key={i} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#555",
              padding:"4px 0",borderBottom:"1px solid #F9F8F4" }}>📧 {c}</div>
          )):(
            <p style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",margin:0 }}>No emails sent to this player yet</p>
          )}
        </div>

        {/* WOW 8: Similar players */}
        <SimilarPlayers player={player} allPlayers={allPlayers} />

        {/* Audit trail */}
        <div style={{ padding:"14px 18px" }}>
          <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",
            textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Change history</div>
          {player.skill_tier_assigned?(
            <div style={{ display:"flex",alignItems:"flex-start",gap:8 }}>
              <span style={{ width:6,height:6,borderRadius:"50%",background:"#9333EA",flexShrink:0,marginTop:4 }}/>
              <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#555" }}>
                Tier overridden to <strong>{player.skill_tier_assigned}</strong> (was {player.skill_tier_reported})
                {player.notes&&` — "${player.notes}"`}
              </span>
            </div>
          ):(
            <p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:0 }}>
              No overrides yet — self-reported {player.skill_tier_reported}
            </p>
          )}
        </div>
      </div>

      {/* Sticky action bar */}
      <div style={{ display:"flex",gap:10,padding:"14px 18px",borderTop:"1px solid #F0EEE8",background:"#fff",flexShrink:0 }}>
        {onRemove&&player.registered_this_season!==false&&(
          <button onClick={()=>onRemove(player)} title="Remove this player from 2027 (admin)"
            style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B",background:"#fff",border:"1px solid #FCA5A5",padding:"8px 12px",borderRadius:8,cursor:"pointer" }}>🗑 Remove</button>
        )}
        <a href={`/wp-admin/admin.php?page=grsh-tm-history&search=${encodeURIComponent(player.email||"")}`}
          style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e",
            textDecoration:"none",border:"1px solid #E8E6DF",padding:"8px 12px",
            borderRadius:8,display:"flex",alignItems:"center",gap:4 }}>📋 History</a>
        <button style={{ flex:1,fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",
          border:"1px solid #E8E6DF",color:"#666",padding:"10px",borderRadius:8,cursor:"pointer" }}
          onClick={handleClose}>Cancel</button>
        <button style={{ flex:2,fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,
          background:"#1a1a2e",color:"#D4A017",border:"none",padding:"10px",borderRadius:8,cursor:"pointer",
          opacity:isDirty?1:0.6 }}
          onClick={handleSave}>{isDirty?"Save changes":"No changes"}</button>
      </div>
    </div>
  );
}

// ─── Main Players component ───────────────────────────────────────────────────
// Export log: administrators can see who downloaded or copied player contact details, and when.
const EXPORT_KIND={ csv_export:"Downloaded CSV", emails_copied:"Copied email addresses", email_draft:"Opened an email draft" };
function ExportLogModal({ onClose }) {
  const [state,setState]=useState({ loading:true,entries:[],error:"" });
  useEffect(()=>{
    if(!IS_LIVE){ setState({ loading:false,entries:[],error:"Not available in demo mode." }); return; }
    fetch(`${API}/players/export-log`,{headers:{"X-WP-Nonce":NONCE}})
      .then(r=>r.ok?r.json():Promise.reject(r.status))
      .then(d=>setState({ loading:false,entries:d.entries||[],error:"" }))
      .catch(s=>setState({ loading:false,entries:[],error:s===403?"Only administrators can read this log.":"Could not load the log. If this is new, the PHP file has not been uploaded yet." }));
  },[]);
  useEffect(()=>{ const k=(e)=>{ if(e.key==="Escape") onClose(); }; window.addEventListener("keydown",k); return ()=>window.removeEventListener("keydown",k); },[onClose]);
  const mono={ fontFamily:"'DM Mono',monospace" };
  const th={ ...mono,fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em",textAlign:"left",padding:"6px 8px",borderBottom:"1px solid #E8E6DF" };
  const td={ ...mono,fontSize:12,color:"#1a1a2e",padding:"8px",borderBottom:"1px solid #F0EEE8",verticalAlign:"top" };
  return (
    <div role="dialog" aria-modal="true" aria-label="Export log" style={{ position:"fixed",inset:0,background:"rgba(20,20,40,.45)",zIndex:100000,display:"flex",alignItems:"center",justifyContent:"center" }} onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} style={{ background:"#fff",borderRadius:14,padding:"22px 24px",width:"min(920px,95vw)",maxHeight:"85vh",overflowY:"auto",boxShadow:"0 24px 60px rgba(0,0,0,.25)" }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
          <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:20,fontWeight:700,color:"#1a1a2e",margin:0 }}>Export log</h2>
          <button onClick={onClose} aria-label="Close" style={{ background:"none",border:"none",fontSize:16,cursor:"pointer",color:"#5B6270" }}>✕</button>
        </div>
        <p style={{ ...mono,fontSize:12,color:"#5B6270",margin:"0 0 12px" }}>The newest 50 times someone downloaded a CSV, copied addresses or opened an email draft from this page. It records how many players, never their addresses.</p>
        {state.loading&&<p style={{ ...mono,fontSize:12 }}>Loading...</p>}
        {state.error&&<p role="alert" style={{ ...mono,fontSize:12,color:"#991B1B" }}>{state.error}</p>}
        {!state.loading&&!state.error&&state.entries.length===0&&<p style={{ ...mono,fontSize:12,color:"#5B6270" }}>Nothing recorded yet. Entries appear after the next export, copy or draft.</p>}
        {state.entries.length>0&&(
          <table style={{ width:"100%",borderCollapse:"collapse" }}>
            <thead><tr><th style={th}>When</th><th style={th}>Who</th><th style={th}>What</th><th style={th}>Players</th><th style={th}>Filters in use</th></tr></thead>
            <tbody>{state.entries.map(e=>(
              <tr key={e.id}><td style={td}>{e.at}</td><td style={td}>{e.who}</td><td style={td}>{EXPORT_KIND[e.kind]||e.kind}</td><td style={td}>{e.count} ({e.with_email} with email)</td><td style={td}>{e.filters}</td></tr>
            ))}</tbody>
          </table>
        )}
      </div>
    </div>
  );
}// Division health: one row per division, worked out from the player list already on this page.
function DivisionHealthModal({ players, onClose, onShow }) {
  const rows=useMemo(()=>divisionHealth({players,caps:DIV_REG.caps,order:DIV_REG.order,labels:DIV_REG.labels,teamOnly:DIV_REG.order.filter(d=>DIV_REG.formats[d]==="teams")}),[players]);
  useEffect(()=>{ const k=(e)=>{ if(e.key==="Escape") onClose(); }; window.addEventListener("keydown",k); return ()=>window.removeEventListener("keydown",k); },[onClose]);
  const mono={ fontFamily:"'DM Mono',monospace" };
  const sevCol={ high:"#991B1B", med:"#92400E", info:"#1E3A8A" };
  const th={ ...mono,fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em",textAlign:"left",padding:"6px 8px",borderBottom:"1px solid #E8E6DF" };
  const td={ ...mono,fontSize:12,color:"#1a1a2e",padding:"9px 8px",borderBottom:"1px solid #F0EEE8",verticalAlign:"top" };
  return (
    <div role="dialog" aria-modal="true" aria-label="Division health" style={{ position:"fixed",inset:0,background:"rgba(20,20,40,.45)",zIndex:100000,display:"flex",alignItems:"center",justifyContent:"center" }} onClick={onClose}>
      <div onClick={e=>e.stopPropagation()} style={{ background:"#fff",borderRadius:14,padding:"22px 24px",width:"min(1080px,95vw)",maxHeight:"88vh",overflowY:"auto",boxShadow:"0 24px 60px rgba(0,0,0,.25)" }}>
        <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:4 }}>
          <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:20,fontWeight:700,color:"#1a1a2e",margin:0 }}>Division health</h2>
          <button onClick={onClose} aria-label="Close" style={{ background:"none",border:"none",fontSize:16,cursor:"pointer",color:"#5B6270" }}>✕</button>
        </div>
        <p style={{ ...mono,fontSize:12,color:"#5B6270",margin:"0 0 12px" }}>Counts registered players only. Pace uses real form sign-ups from the last 14 days; imported records are ignored.</p>
        <table style={{ width:"100%",borderCollapse:"collapse" }}>
          <thead><tr><th style={th}>Division</th><th style={th}>Registered / cap</th><th style={th}>Paid · waived</th><th style={th}>Goalies</th><th style={th}>Pace</th><th style={th}>Watch</th><th style={th}></th></tr></thead>
          <tbody>
            {rows.map(r=>(
              <tr key={r.div}>
                <td style={{ ...td,fontWeight:600 }}>{r.label}</td>
                <td style={td}>
                  <div>{r.registered}{r.cap>0?` / ${r.cap}`:""}{r.pct!==null&&<span style={{ color:"#5B6270" }}> ({r.pct}%)</span>}</div>
                  {r.cap>0&&<div role="img" aria-label={`${r.pct}% of capacity`} style={{ height:6,background:"#E8E6DF",borderRadius:99,overflow:"hidden",marginTop:4,width:120 }}><div style={{ height:"100%",width:`${Math.min(100,r.pct)}%`,background:r.pct>100?"#991B1B":r.pct>=80?"#92400E":"#1a1a2e" }}/></div>}
                </td>
                <td style={td}>{r.teamOnly?"–":`${r.paid} · ${r.waived}`}</td>
                <td style={{ ...td,color:r.goalies===0&&r.registered>0&&!r.teamOnly?"#991B1B":"#1a1a2e",fontWeight:r.goalies===0&&r.registered>0&&!r.teamOnly?700:400 }}>{r.teamOnly?"–":<>{r.goalies}{r.goalies===0&&r.registered>0&&" ⚠"}</>}</td>
                <td style={{ ...td,maxWidth:220 }}>{r.projection.text}</td>
                <td style={td}>{r.flags.length===0?<span style={{ color:"#5B6270" }}>Nothing flagged</span>:r.flags.map((f,i)=><div key={i} style={{ color:sevCol[f.sev] }}>{f.sev==="high"?"⚠ ":""}{f.text}</div>)}</td>
                <td style={td}><button onClick={()=>onShow(r.div)} style={{ ...mono,fontSize:11,background:"#fff",border:"1px solid #E8E6DF",borderRadius:6,padding:"3px 10px",cursor:"pointer" }}>Show players</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ ...mono,fontSize:11,color:"#5B6270",margin:"12px 0 0",lineHeight:1.5 }}>Limits: caps come from Settings, so check them there. A goalie count of zero is flagged because it is always a problem; how many goalies each division needs is not stored, so no other target is assumed. There is no comparison with last year because last season's sign-up dates are not kept. This view does not publish anything to the public counter.</p>
      </div>
    </div>
  );
}// One place to see how the 13 GRSH screens group together (WordPress only allows a flat submenu).
const NAV_GROUPS=[
  {label:"Registration",items:[["grsh-tm-players","Players"],["grsh-tm-invite-captain","Invite Captain"],["grsh-tm-history-import","Import History"]]},
  {label:"Teams",items:[["grsh-tm-rosters","Rosters"],["grsh-tm-full-teams","Captain Teams"],["grsh-captain-sync","Captain Sync"]]},
  {label:"Draft day",items:[["grsh-tm-draft","Draft"],["grsh-tm-alternates","Alternates"],["grsh-score-sheets","Print Score Sheets"]]},
  {label:"Insights",items:[["grsh-tm-dashboard","Dashboard"],["grsh-tm-reports","Reports"],["grsh-tm-history","History"]]},
  {label:"Setup",items:[["grsh-tm-settings","Settings"]]},
];
function SectionNav({ current }) {
  return (
    <nav aria-label="GRSH sections" style={{ display:"flex",flexWrap:"wrap",gap:"6px 18px",marginBottom:10,paddingBottom:8,borderBottom:"1px solid #E8E6DF" }}>
      {NAV_GROUPS.map(g=>(
        <div key={g.label} style={{ display:"flex",alignItems:"center",gap:4,flexWrap:"wrap" }}>
          <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginRight:2 }}>{g.label}</span>
          {g.items.map(([slug,label])=>(
            <a key={slug} href={`/wp-admin/admin.php?page=${slug}`} aria-current={slug===current?"page":undefined}
              style={{ fontFamily:"'DM Mono',monospace",fontSize:12,textDecoration:"none",padding:"3px 10px",borderRadius:99,color:slug===current?"#D4A017":"#1a1a2e",background:slug===current?"#1a1a2e":"transparent",border:`1px solid ${slug===current?"#1a1a2e":"#E8E6DF"}` }}>{label}</a>
          ))}
        </div>
      ))}
    </nav>
  );
}export default function Players() {
  const [players,    setPlayers]    = useState([]);
  const [loading,    setLoading]    = useState(true);
  const [search,     setSearch]     = useState("");
  const [isNL,       setIsNL]       = useState(false);     // WOW 1 NL mode
  const [showNLHint, setShowNLHint] = useState(false);
  const [filterDiv,  setFilterDiv]  = useState("");
  const [filterPos,  setFilterPos]  = useState("");
  const [filterStatus,  setFilterStatus]  = useState("");
  const [filterPayment, setFilterPayment] = useState("");
  const [filterType,    setFilterType]    = useState("");
  const [filterWarn,    setFilterWarn]    = useState(false);
  const [selected,      setSelected]      = useState(null);
  const [editingAdj,    setEditingAdj]    = useState(null);
  const [sortKey,  setSortKey]  = useState("score");       // #1 default sort by score
  const [sortDir,  setSortDir]  = useState("desc");
  const [page,     setPage]     = useState(1);
  const [pageSize, setPageSize] = useState(PAGE_SIZE);
  const [scope,    setScope]    = useState("all");   // all | registered | returning
  const scopeInit = useRef(false);
  const [invites,     setInvites]     = useState({});
  const [renewSettings,setRenewSettings]=useState(null);
  const [showInvite,  setShowInvite]  = useState(false);
  const [funnel,      setFunnel]      = useState("");      // renewal funnel stage filter
  const [queueKey,    setQueueKey]    = useState("");      // attention-queue filter
  const [queueOpen,   setQueueOpen]   = useState(true);
  const [selectedIds,   setSelectedIds]   = useState(new Set());
  const [hoveredRow,    setHoveredRow]    = useState(null);
  const [inlineTierRow, setInlineTierRow] = useState(null); // #15 inline tier edit
  const [undoStack,     setUndoStack]     = useState([]);   // #28 undo
  const [toast,         setToast]         = useState(null);
  const [visibleCols,   setVisibleCols]   = useState(     // #3 column customization
    ["player","division","position","tier","score","age","type","payment","status"]
  );
  const [showColMenu,   setShowColMenu]   = useState(false);
  const [savedViews,setSavedViews]=useState(()=>{
    try{ const raw=JSON.parse(localStorage.getItem(VIEWS_KEY)||"[]"); return [...DEFAULT_VIEWS,...(Array.isArray(raw)?raw.filter(v=>v&&v.name&&v.filters):[])]; }catch{ return DEFAULT_VIEWS; }
  });
  const [showSaveView,  setShowSaveView]  = useState(false);
  const [newViewName,   setNewViewName]   = useState("");
  const [activeView,    setActiveView]    = useState(null);
  const [showJersey,    setShowJersey]    = useState(false);  // #8
  const [showDraftPrev, setShowDraftPrev] = useState(false);  // WOW 4
  const [showDupes,     setShowDupes]     = useState(false);  // WOW 5
  const [removing,      setRemoving]      = useState(null);   // player being removed
  const [showRemoved,   setShowRemoved]   = useState(false);
  const [removedUndo,   setRemovedUndo]   = useState(null);   // { log_id, name }
  const undoTimer = useRef(null);
  const [dismissedDupes,setDismissedDupes]=useState([]);
  const [showEmail,     setShowEmail]     = useState(false);  // WOW 6
  const [showShortcuts, setShowShortcuts] = useState(false);  // #23
  const [showPipeline,  setShowPipeline]  = useState(true);   // #14 pipeline
  const [isOffline,     setIsOffline]     = useState(!navigator.onLine); // WOW 10
  const [offlineChanges,setOfflineChanges]= useState(0);
  const [liveCount,     setLiveCount]     = useState(null);   // WOW 2 live feed
  const [loadError,setLoadError]=useState("");
  const [lastLoaded,setLastLoaded]=useState(null);
  const [refreshing,setRefreshing]=useState(false);
  const [showMore,setShowMore]=useState(false);
  const [showHealth,setShowHealth]=useState(false);
  const [showExportLog,setShowExportLog]=useState(false);
  const [overviewOpen,setOverviewOpen]=useState(()=>{ try{ return localStorage.getItem("grsh_players_overview")!=="0"; }catch{ return true; } });
  const [shortcutsOn,setShortcutsOn]=useState(()=>{ try{ return localStorage.getItem("grsh_players_shortcuts")!=="0"; }catch{ return true; } });
  const urlReady=useRef(false);  const searchRef = useRef();

  const showToast = (msg,dur=3000)=>{ setToast(msg); setTimeout(()=>setToast(null),dur); };
  const snapshot  = () => JSON.parse(JSON.stringify(players));
  // Saves one change to the server. Returns true when saved. Demo mode (outside WordPress) always "succeeds".
  const patchPlayer=async(id,body)=>{
    if(!IS_LIVE) return true;
    try{ const res=await fetch(`${API}/players/${id}`,{method:"PATCH",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify(body)}); return res.ok; }
    catch{ return false; }
  };
  const pushUndo=(snap,revert)=>setUndoStack(s=>[{snap,revert},...s].slice(0,5));
  const handleUndo=()=>{
    if(!undoStack.length) return;
    const e=undoStack[0];
    setPlayers(e.snap||e); setUndoStack(s=>s.slice(1));
    if(e.revert){ Promise.resolve(e.revert()).then(ok=>showToast(ok===false?"Undone here, but the server could not be updated. Reload and check.":"↩ Undo applied",6000)); }
    else showToast("↩ Undo applied");
  };

  // WOW 10: offline detection
  useEffect(()=>{
    const goOnline  = ()=>{ setIsOffline(false); if(offlineChanges>0){showToast(`📡 Back online — syncing ${offlineChanges} changes`);setOfflineChanges(0);} };
    const goOffline = ()=>setIsOffline(true);
    window.addEventListener("online",goOnline);
    window.addEventListener("offline",goOffline);
    return()=>{ window.removeEventListener("online",goOnline); window.removeEventListener("offline",goOffline); };
  },[offlineChanges]);

  // WOW 2: Live registration feed — poll every 30s
  useEffect(()=>{
    const poll=()=>{
      fetch(`${API}/sync/status`,{headers:{"X-WP-Nonce":NONCE}})
        .then(r=>r.ok?r.json():null)
        .then(d=>{ if(d?.total_entries&&d.total_entries!==liveCount){setLiveCount(d.total_entries);} })
        .catch(()=>{});
    };
    const t=setInterval(poll,30000);
    return()=>clearInterval(t);
  },[liveCount]);

  // Default the scope to current-season registrants once data arrives (if there are any).
  useEffect(()=>{
    if(scopeInit.current||!players.length) return;
    scopeInit.current=true;
    if(players.some(x=>x.registered_this_season!==false)&&players.some(x=>x.registered_this_season===false)) setScope("registered");
  },[players]);

  // Renewal invite status (silent on failure: the funnel then shows everyone as "not invited")
  const loadInvites=()=>{
    fetch(`${API}/renewals`,{headers:{"X-WP-Nonce":NONCE}})
      .then(r=>r.ok?r.json():null)
      .then(d=>{ if(d){ setInvites(d.invites||{}); setRenewSettings(d.settings||null); } })
      .catch(()=>{});
  };
  useEffect(()=>{ loadInvites(); },[]);

  // Divisions come from Settings so this page matches Settings and Rosters
  const [divTick,setDivTick]=useState(0);
  useEffect(()=>{
    fetch(`${API}/players/divisions`,{headers:{"X-WP-Nonce":NONCE}})
      .then(r=>r.ok?r.json():null)
      .then(d=>{ if(applyDivisions(normalizeDivisions(d),DIV_REG)) setDivTick(t=>t+1); })
      .catch(()=>{});
  },[]);

  // Fetch players
  useEffect(()=>{
    setLoading(true);
    fetch(`${API}/players`,{headers:{"X-WP-Nonce":NONCE}})
      .then(r=>r.ok?r.json():null)
      .then(d=>{
        const list=Array.isArray(d)?d:(Array.isArray(d?.players)?d.players:null);
        if(list){ setPlayers(list); setLoadError(""); setLastLoaded(new Date()); }
        else if(IS_LIVE){ setPlayers([]); setLoadError("Could not load players from the server, so this list is empty. It is not your real data. Try again, and check your login if it keeps failing."); }
        else setPlayers(MOCK_PLAYERS);
        if(Array.isArray(d?.dismissed_duplicates)) setDismissedDupes(d.dismissed_duplicates);
        setLoading(false);
      })
      .catch(()=>{
        if(IS_LIVE){ setPlayers([]); setLoadError("Network error while loading players, so this list is empty. It is not your real data. Try again."); }
        else setPlayers(MOCK_PLAYERS);
        setLoading(false);
      });
  },[]);

  const reloadPlayers=()=>fetch(`${API}/players`,{headers:{"X-WP-Nonce":NONCE}}).then(r=>r.ok?r.json():null)
    .then(d=>{ const list=Array.isArray(d)?d:(Array.isArray(d?.players)?d.players:null); if(list){ setPlayers(list); setLoadError(""); setLastLoaded(new Date()); } }).catch(()=>{});
  const refreshNow=async()=>{ setRefreshing(true); await reloadPlayers(); loadInvites(); setRefreshing(false); showToast("Refreshed"); };
  const afterRemove=(d)=>{
    setRemoving(null); setSelected(null); reloadPlayers();
    setRemovedUndo({ log_id:d.log_id, name:d.name });
    clearTimeout(undoTimer.current); undoTimer.current=setTimeout(()=>setRemovedUndo(null),15000);
  };
  const undoRemove=async()=>{
    if(!removedUndo) return;
    const {ok,d}=await apiJson(`/players/removed/${removedUndo.log_id}/restore`,{method:"POST"}).catch(()=>({ok:false,d:{}}));
    setRemovedUndo(null);
    if(ok){ reloadPlayers(); showToast(`↩ ${d?.name||"Player"} restored`); } else showToast(d?.error||"Restore failed.",5000);
  };

  // Keyboard shortcuts — #23
  useEffect(()=>{
    const h=(e)=>{
      const typing=["INPUT","TEXTAREA","SELECT"].includes(document.activeElement?.tagName)||!!document.activeElement?.isContentEditable;
      if(!shortcutsOn&&e.key!=="Escape") return;
      if(e.key==="/"&&!typing){
        e.preventDefault(); searchRef.current?.focus();
      }
      if((e.metaKey||e.ctrlKey)&&e.key==="z"&&!typing){ e.preventDefault(); handleUndo(); }
      if(e.key==="Escape"){ setSelected(null); setInlineTierRow(null); setShowColMenu(false); setShowMore(false); }
      if(e.key==="ArrowDown"&&selected&&!typing){
        const idx=filtered.findIndex(p=>p.id===selected.id);
        if(idx<filtered.length-1)setSelected(filtered[idx+1]);
      }
      if(e.key==="ArrowUp"&&selected&&!typing){
        const idx=filtered.findIndex(p=>p.id===selected.id);
        if(idx>0)setSelected(filtered[idx-1]);
      }
      if(e.key==="?"&&!typing){ setShowShortcuts(s=>!s); }
    };
    window.addEventListener("keydown",h);
    return()=>window.removeEventListener("keydown",h);
  },[selected,undoStack,shortcutsOn]);

  useEffect(()=>{ try{ localStorage.setItem(VIEWS_KEY,JSON.stringify(savedViews.filter(v=>!DEFAULT_VIEWS.some(d=>d.name===v.name)))); }catch{} },[savedViews]);
  useEffect(()=>{ try{ localStorage.setItem("grsh_players_shortcuts",shortcutsOn?"1":"0"); }catch{} },[shortcutsOn]);
  useEffect(()=>{ try{ localStorage.setItem("grsh_players_overview",overviewOpen?"1":"0"); }catch{} },[overviewOpen]);

  // Filters live in the address bar (f_ params) so a view can be bookmarked, shared with another admin, and survives refresh.
  useEffect(()=>{
    if(urlReady.current) return; urlReady.current=true;
    const u=new URLSearchParams(window.location.search); const g=(k)=>u.get("f_"+k)||"";
    if(g("q")) setSearch(g("q")); if(g("nl")==="1") setIsNL(true);
    if(g("div")) setFilterDiv(g("div")); if(g("pos")) setFilterPos(g("pos")); if(g("status")) setFilterStatus(g("status"));
    if(g("pay")) setFilterPayment(g("pay")); if(g("type")) setFilterType(g("type")); if(g("warn")==="1") setFilterWarn(true);
    if(["registered","returning","all"].includes(g("scope"))){ setScope(g("scope")); scopeInit.current=true; }
    if(g("sort")) setSortKey(g("sort")); if(g("dir")==="asc"||g("dir")==="desc") setSortDir(g("dir"));
  },[]);
  useEffect(()=>{
    if(!urlReady.current) return;
    const u=new URLSearchParams(window.location.search);
    const put=(k,v)=>{ if(v) u.set("f_"+k,v); else u.delete("f_"+k); };
    put("q",search); put("nl",isNL?"1":""); put("div",filterDiv); put("pos",filterPos); put("status",filterStatus); put("pay",filterPayment); put("type",filterType); put("warn",filterWarn?"1":"");
    put("scope",scope!=="all"?scope:""); put("sort",sortKey!=="score"?sortKey:""); put("dir",sortDir!=="desc"?sortDir:"");
    try{ window.history.replaceState(null,"",`${window.location.pathname}?${u.toString()}${window.location.hash}`); }catch{}
  },[search,isNL,filterDiv,filterPos,filterStatus,filterPayment,filterType,filterWarn,scope,sortKey,sortDir]);  // Score range for spark bar — #5
  const scoreRange = useMemo(()=>{
    const scores=players.map(p=>computeScore(p.skill_tier_reported,p.years_experience,p.committee_score_adjustment));
    return { min:Math.min(...scores,0), max:Math.max(...scores,15) };
  },[players]);

  // Division capacity warnings — #13
  const capWarnings = useMemo(()=>{
    const counts={};
    players.forEach(p=>{ if(p.division_requested&&p.registered_this_season!==false){counts[p.division_requested]=(counts[p.division_requested]||0)+1; }});
    return Object.entries(counts).filter(([div,n])=>capOf(div)>0&&n>capOf(div));
  },[players]);

  // Duplicates — WOW 5
  const dupeCount = useMemo(()=>detectDuplicates(players,dismissedDupes).length,[players,dismissedDupes]);

  const dupIds = useMemo(()=>{ const s=new Set(); detectDuplicates(players,dismissedDupes).forEach(([a,b])=>{s.add(a);s.add(b);}); return s; },[players,dismissedDupes]);

  // Filter
  const filtered = useMemo(()=>{
    let p = [...players];
    if(search){
      p = isNL ? nlSearch(search,p) : p.filter(x=>`${x.first_name} ${x.last_name} ${x.email} ${x.skill_tier_reported}`.toLowerCase().includes(search.toLowerCase()));
    }
    if(funnel){ p=p.filter(x=>renewStage(x,invites)===funnel); }
    else {
      if(scope==='registered') p=p.filter(x=>x.registered_this_season!==false);
      if(scope==='returning')  p=p.filter(x=>x.registered_this_season===false);
    }
    if(queueKey&&QUEUE_FILTERS[queueKey]) p=p.filter(x=>QUEUE_FILTERS[queueKey](x,{invites,dupIds}));
    if(filterDiv)     p=p.filter(x=>x.division_requested===filterDiv);
    if(filterPos)     p=p.filter(x=>x.position===filterPos);
    if(filterStatus)  p=p.filter(x=>x.status===filterStatus);
    if(filterPayment) p=p.filter(x=>x.payment_status===filterPayment);
    if(filterType)    p=p.filter(x=>x.player_type===filterType);
    if(filterWarn)    p=p.filter(isWarn);
    p.sort((a,b)=>{
      if(sortKey==="score"){
        const av=computeScore(a.skill_tier_reported,a.years_experience,a.committee_score_adjustment);
        const bv=computeScore(b.skill_tier_reported,b.years_experience,b.committee_score_adjustment);
        return sortDir==="asc"?av-bv:bv-av;
      }
      let av=a[sortKey]??"", bv=b[sortKey]??"";
      if(typeof av==="string")av=av.toLowerCase();
      if(typeof bv==="string")bv=bv.toLowerCase();
      return sortDir==="asc"?(av>bv?1:-1):(av<bv?1:-1);
    });
    return p;
  },[players,search,isNL,filterDiv,filterPos,filterStatus,filterPayment,filterType,filterWarn,scope,funnel,queueKey,invites,dupIds,sortKey,sortDir]);

  const regCount = useMemo(()=>players.filter(x=>x.registered_this_season!==false).length,[players]);
  const retCount = players.length-regCount;

  // Stats (dynamic to filter — #20)
  const stats = useMemo(()=>({
    total:   filtered.length,
    paid:    filtered.filter(p=>p.registered_this_season!==false&&p.payment_status==="paid").length,
    unpaid:  filtered.filter(p=>p.registered_this_season!==false&&p.payment_status==="pending").length,
    waived:  filtered.filter(p=>p.registered_this_season!==false&&p.payment_status==="waived").length,
    subs:    filtered.filter(p=>p.player_type==="sub").length,
    goalies: filtered.filter(p=>p.position==="goaltender").length,
    warnings:filtered.filter(isWarn).length,
  }),[filtered]);

  const funnelCounts = useMemo(()=>{
    const c={not_invited:0,invited:0,opened:0,registered:0,paid:0};
    players.forEach(p=>{ const st=renewStage(p,invites); if(st) c[st]++; });
    return c;
  },[players,invites]);
  const cohortTotal = Object.values(funnelCounts).reduce((a,b)=>a+b,0);

  // Invite targets: selected returning players (if any), otherwise everyone not yet invited
  const inviteTargets = useMemo(()=>{
    const pool=players.filter(p=>renewStage(p,invites)==="not_invited"&&p.email);
    if(selectedIds.size>0){
      const sel=players.filter(p=>selectedIds.has(p.id)&&p.registered_this_season===false&&p.email);
      if(sel.length) return sel;
    }
    return pool;
  },[players,invites,selectedIds]);

  const queueItems = useMemo(()=>{
    const items=[]; const n=(f)=>players.filter(f).length;
    const unpaid=n(QUEUE_FILTERS.unpaid_on_team);
    if(unpaid) items.push({key:"unpaid_on_team",sev:"high",count:unpaid,text:`player${unpaid!==1?"s are":" is"} on a team but ha${unpaid!==1?"ven't":"sn't"} paid`});
    capWarnings.forEach(([div,c])=>items.push({key:`cap_${div}`,sev:"high",count:c-capOf(div),text:`over capacity in ${DIVISION_LABEL[div]||div} (${c}/${capOf(div)})`,div,cta:"Show division"}));
    const inc=n(QUEUE_FILTERS.incomplete);
    if(inc) items.push({key:"incomplete",sev:"med",count:inc,text:`registrant${inc!==1?"s":""} missing a division, position or age`});
    if(dupeCount) items.push({key:"duplicates",sev:"med",count:dupeCount,text:`possible duplicate record${dupeCount!==1?"s":""}`,cta:"Review"});
    const sb=n(QUEUE_FILTERS.sandbagging);
    if(sb) items.push({key:"sandbagging",sev:"med",count:sb,text:`sandbagging flag${sb!==1?"s":""} to review`});
    const am=n(QUEUE_FILTERS.age_mismatch); if(am) items.push({key:"age_mismatch",sev:"med",count:am,text:`player${am!==1?"s":""} under 45 registered for 45A`});
    const im=n(QUEUE_FILTERS.imported_only); if(im) items.push({key:"imported_only",sev:"info",count:im,text:`registration${im!==1?"s":""} created by the historical import, not a form. Confirm they really registered`,cta:"Review"});
    const no7=players.filter(p=>QUEUE_FILTERS.not_opened_7(p,{invites})).length;
    if(no7) items.push({key:"not_opened_7",sev:"info",count:no7,text:`returning player${no7!==1?"s were":" was"} invited over a week ago and never opened the invite`,cta:"Review"});
    const up7=n(QUEUE_FILTERS.unpaid_7);
    if(up7) items.push({key:"unpaid_7",sev:"med",count:up7,text:`registered over a week ago and still ${up7!==1?"haven't":"hasn't"} paid`,cta:"Review"});
    if(funnelCounts.opened) items.push({key:"funnel_opened",sev:"info",count:funnelCounts.opened,text:`opened their renewal invite but haven't registered`,funnel:"opened",cta:"Nudge"});
    if(funnelCounts.not_invited) items.push({key:"not_registered",sev:"info",count:funnelCounts.not_invited,text:`returning player${funnelCounts.not_invited!==1?"s have":" has"} not registered yet`,funnel:"not_invited",cta:"Show"});    const order={high:0,med:1,info:2};
    return items.sort((a,b)=>order[a.sev]-order[b.sev]);
  },[players,capWarnings,dupeCount,funnelCounts,invites]);

  const runQueueAction=(it)=>{
    if(it.invite){ setShowInvite(true); return; }
    if(it.key==="duplicates"){ setShowDupes(true); return; }
    clearFilters(); setFunnel("");
    if(it.funnel){ setFunnel(it.funnel); return; }
    if(it.div){ setScope("registered"); setFilterDiv(it.div); setQueueKey(""); return; }
    setScope(it.key==="not_opened_7"?"returning":"registered"); setQueueKey(it.key);
  };

  const totalPages = Math.max(1,Math.ceil(filtered.length/pageSize));
  const paginated  = filtered.slice((page-1)*pageSize,page*pageSize);

  const handleSort=(key)=>{ if(sortKey===key)setSortDir(d=>d==="asc"?"desc":"asc"); else{setSortKey(key);setSortDir("desc");} };
  const clearFilters=()=>{ setSearch("");setFilterDiv("");setFilterPos("");setFilterStatus("");setFilterPayment("");setFilterType("");setFilterWarn(false);setFunnel("");setQueueKey("");setPage(1);setActiveView(null); };
  const applyView=(view)=>{ clearFilters(); Object.entries(view.filters).forEach(([k,v])=>{ const setters={filterDiv:setFilterDiv,filterPos:setFilterPos,filterStatus:setFilterStatus,filterPayment:setFilterPayment,filterType:setFilterType,filterWarn:setFilterWarn}; setters[k]?.(v); }); setActiveView(view.name); };

  // Fills in age, division or position the importer could not. Returns true when saved.
  const handleFixInfo=async(player,patch)=>{
    if(isOffline){ showToast("You are offline. Try again when you are back online."); return false; }
    const merge=(saved)=>{
      const next={...saved,...patch};
      setPlayers(ps=>ps.map(p=>p.id===player.id?{...p,...next}:p));
      setSelected(s=>s&&s.id===player.id?{...s,...next}:s);
    };
    if(!IS_LIVE){ merge({}); showToast("✓ Saved"); return true; }
    try{
      const res=await fetch(`${API}/players/${player.id}`,{method:"PATCH",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify(patch)});
      if(!res.ok){
        let msg="Could not save."; try{ const j=await res.json(); if(j&&j.error) msg=j.error; }catch{}
        showToast(`⚠ ${msg}`); return false;
      }
      let saved={}; try{ saved=await res.json(); }catch{}
      saved=saved&&typeof saved==="object"?saved:{};
      // An old copy of the PHP ignores age/division/position and still answers 200. Only call it saved if the server echoed the value back.
      const notSaved=Object.keys(patch).filter(k=>String(saved[k]??"")!==String(patch[k]));
      if(notSaved.length){ showToast("⚠ The server did not save that. Upload the latest plugin PHP files, then try again."); return false; }
      merge(saved);
      showToast("✓ Saved");
      return true;
    }catch{ showToast("⚠ Could not save. Check your connection."); return false; }
  };

  const handleSave=async(updated)=>{
    const snap=snapshot();
    const old=players.find(p=>p.id===updated.id)||{};
    pushUndo(snap,()=>patchPlayer(updated.id,{skill_tier_assigned:old.skill_tier_assigned||"",notes:old.notes||"",status:old.status||"registered"}));
    if(isOffline){ setOfflineChanges(c=>c+1); setPlayers(ps=>ps.map(p=>p.id===updated.id?{...p,...updated}:p)); showToast("⚡ Saved offline — will sync when back online"); return; }
    try{
      const res=await fetch(`${API}/players/${updated.id}`,{method:"PATCH",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify({skill_tier_assigned:updated.skill_tier_assigned,notes:updated.notes,status:updated.status})});
      const saved=res.ok?await res.json():updated;
      setPlayers(ps=>ps.map(p=>p.id===updated.id?{...p,...saved}:p));
    }catch{ setPlayers(ps=>ps.map(p=>p.id===updated.id?updated:p)); }
    setSelected(null);
    showToast("✓ Player saved");
  };

  const handleAdjSave=async(value,note)=>{
    if(!editingAdj) return;
    const id=editingAdj.id;
    const snap=snapshot();
    const oldAdj=editingAdj.committee_score_adjustment||0, oldNote=editingAdj.committee_adjustment_note||"";
    pushUndo(snap,()=>patchPlayer(id,{committee_score_adjustment:oldAdj,committee_adjustment_note:oldNote}));
    setPlayers(ps=>ps.map(p=>p.id===id?{...p,committee_score_adjustment:value,committee_adjustment_note:note}:p));
    try{ await fetch(`${API}/players/${id}`,{method:"PATCH",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify({committee_score_adjustment:value,committee_adjustment_note:note})}); }catch{}
    setEditingAdj(null);
    showToast("✓ Score adjusted");
  };

  // #15 inline tier save: saved to the server; Undo puts the old tier back on the server too.
  const saveInlineTier=async(player,newTier)=>{
    const snap=snapshot(); const oldTier=player.skill_tier_assigned||"";
    pushUndo(snap,()=>patchPlayer(player.id,{skill_tier_assigned:oldTier}));
    setPlayers(ps=>ps.map(p=>p.id===player.id?{...p,skill_tier_assigned:newTier}:p));
    setInlineTierRow(null);
    const ok=await patchPlayer(player.id,{skill_tier_assigned:newTier});
    if(!ok){
      setPlayers(ps=>ps.map(p=>p.id===player.id?{...p,skill_tier_assigned:player.skill_tier_assigned||null}:p));
      setUndoStack(s=>s.slice(1));
      showToast("Tier was NOT saved (the server refused it). Nothing changed.",6000);
    } else showToast(`✓ Tier saved: ${newTier}`);
  };

  // #11 bulk status change: saved to the server for every selected player; any that fail are put back.
  const bulkUpdateStatus=async(newStatus)=>{
    const ids=[...selectedIds];
    if(!window.confirm(`Change status to "${newStatus.replace("_"," ")}" for ${ids.length} player${ids.length!==1?"s":""}? This is saved immediately.`)) return;
    const before=Object.fromEntries(players.filter(p=>ids.includes(p.id)).map(p=>[p.id,p.status]));
    pushUndo(snapshot(),()=>Promise.all(ids.map(id=>patchPlayer(id,{status:before[id]||"registered"}))).then(r=>r.every(Boolean)));
    setPlayers(ps=>ps.map(p=>ids.includes(p.id)?{...p,status:newStatus}:p));
    setSelectedIds(new Set());
    const results=await Promise.all(ids.map(id=>patchPlayer(id,{status:newStatus}).then(ok=>[id,ok])));
    const failed=results.filter(([,ok])=>!ok).map(([id])=>id);
    if(failed.length){
      setPlayers(ps=>ps.map(p=>failed.includes(p.id)?{...p,status:before[p.id]}:p));
      showToast(`${failed.length} of ${ids.length} could not be saved and were put back`,7000);
    } else showToast(`✓ ${ids.length} player${ids.length!==1?"s":""} saved`);
  };

  // #8 Jersey size view
  const jerseyView = useMemo(()=>{
    const counts={};
    filtered.forEach(p=>{ if(p.jersey_size){counts[p.jersey_size]=(counts[p.jersey_size]||0)+1; }});
    return counts;
  },[filtered]);

  // Audit trail: records that an export, copy or draft happened. Counts and filter NAMES only, never addresses or the search text itself.
  const logExport=async(kind,list)=>{
    if(!IS_LIVE) return;
    const bits=[search&&"text search",filterDiv&&`division ${DIVISION_LABEL[filterDiv]||filterDiv}`,filterPos&&`position ${filterPos}`,filterStatus&&`status ${filterStatus}`,filterPayment&&`payment ${filterPayment}`,filterType&&`type ${filterType}`,filterWarn&&"warnings only",scope!=="all"&&`scope ${scope}`,funnel&&`funnel ${funnel}`,queueKey&&`queue ${queueKey}`,selectedIds.size>0&&`${selectedIds.size} hand-picked`].filter(Boolean);
    try{
      const res=await fetch(`${API}/players/export-log`,{method:"POST",headers:{"Content-Type":"application/json","X-WP-Nonce":NONCE},body:JSON.stringify({kind,count:list.length,with_email:recipientEmails(list).length,filters:bits.join("; ")||"no filters"})});
      if(!res.ok) throw new Error(String(res.status));
    }catch{ showToast("Warning: this could not be written to the audit log. Tell an administrator.",8000); }
  };

  // Email: this page does NOT send mail. It copies the addresses and opens a draft in the admin's own email app.
  const handleSendEmail=(subject,body)=>{
    const targets=selectedIds.size>0?players.filter(p=>selectedIds.has(p.id)):filtered;
    const addrs=targets.map(p=>p.email).filter(Boolean);
    logExport("email_draft",targets);
    let copied=false;
    try{ navigator.clipboard?.writeText(addrs.join(", ")); copied=true; }catch{}
    if(addrs.length<=40){
      window.location.href=`mailto:?bcc=${encodeURIComponent(addrs.join(","))}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    }
    showToast(`${copied?"Copied":"Could not copy"} ${addrs.length} address${addrs.length!==1?"es":""}${addrs.length>40?". Too many for a draft link, paste them into BCC":""}. Nothing was sent.`,7000);
    setShowEmail(false);
  };

  // Export CSV
  const exportCSV=()=>{ logExport("csv_export",filtered);
    const rows=[["Last","First","Email","Phone","Division","Position","Tier","Score","Age","Type","Payment","Status","Jersey"],
      ...filtered.map(p=>[p.last_name,p.first_name,p.email,p.phone||"",DIVISION_LABEL[p.division_requested]||"",positionsOf(p).map(x=>POSITION_LABEL[x]).join(" / "),p.skill_tier_assigned||p.skill_tier_reported,computeScore(p.skill_tier_reported,p.years_experience,p.committee_score_adjustment).toFixed(1),p.age,p.player_type,p.payment_status,p.status,p.jersey_size||""])];
    // Quote every cell, double any quotes, and defuse cells that start with = + - @ (spreadsheet formula injection from registrant-typed text).
    const esc=(c)=>{ let v=String(c??""); if(/^[=+\-@\t\r]/.test(v)) v="'"+v; return `"${v.replace(/"/g,'""')}"`; };
    const csv=rows.map(r=>r.map(esc).join(",")).join("\n");
    const blob=new Blob([csv],{type:"text/csv"});
    const url=URL.createObjectURL(blob);
    const a=document.createElement("a");
    a.href=url;a.download="grsh-players-2027.csv";a.click();URL.revokeObjectURL(url);
  };

  const toggleSelect=(id,e)=>{ e.stopPropagation(); setSelectedIds(prev=>{const n=new Set(prev);n.has(id)?n.delete(id):n.add(id);return n;}); };
  const activeFilters=[filterDiv,filterPos,filterStatus,filterPayment,filterType].filter(Boolean).length+(filterWarn?1:0);
  const SortIcon=({k})=><span style={{ marginLeft:3,opacity:sortKey===k?1:0.25,fontSize:11 }}>{sortKey===k?(sortDir==="asc"?"↑":"↓"):"↕"}</span>;
  // Counts beside each filter option ("45A (12)"), worked out inside the current scope.
  const inScope=players.filter(x=>funnel?renewStage(x,invites)===funnel:scope==="registered"?x.registered_this_season!==false:scope==="returning"?x.registered_this_season===false:true);
  const tally=(fn)=>inScope.reduce((a,p)=>{ const v=fn(p); (Array.isArray(v)?v:[v]).forEach(k=>{ if(k) a[k]=(a[k]||0)+1; }); return a; },{});
  const cnt={ div:tally(p=>p.division_requested), pos:tally(p=>positionsOf(p)), status:tally(p=>p.status), pay:tally(p=>p.payment_status), type:tally(p=>p.player_type) };  const ALL_COLS=[{k:"player",l:"Player"},{k:"division",l:"Division"},{k:"position",l:"Position"},{k:"tier",l:"Tier"},{k:"score",l:"Score"},{k:"age",l:"Age"},{k:"type",l:"Type"},{k:"payment",l:"Payment"},{k:"status",l:"Status"}];

  return (
    <div className="p-root" style={{ background:"#F6F5F0",minHeight:"100vh" }}>
      <style>{`
        @keyframes shimmer{0%{background-position:-400px 0}100%{background-position:400px 0}}
        @keyframes slideUp{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes pulse{0%,100%{opacity:1}50%{opacity:.5}}
        .prow:hover{background:#F0F4FF!important}
        .prow:focus{outline:2px solid #1a1a2e;outline-offset:-2px}
        .p-root :is(button,select,input,textarea,a,[tabindex]):focus-visible{outline:2px solid #1a1a2e!important;outline-offset:2px!important;box-shadow:0 0 0 4px rgba(212,160,23,.55)!important}
        .p-root button,.p-root select{min-height:28px}
        .p-root input[type=checkbox]{width:18px;height:18px;cursor:pointer}
        .p-root td,.p-root th{font-variant-numeric:tabular-nums}
        .p-overview{display:grid;grid-template-columns:minmax(300px,5fr) 7fr;gap:8px;margin-bottom:8px;align-items:start}
        .p-overview > div{margin-bottom:0!important}
        .p-overview > div > div{margin-bottom:0!important}
        @media(max-width:1100px){.p-overview{grid-template-columns:1fr}}
        .p-more-menu{position:absolute;top:110%;right:0;z-index:160;background:#fff;border:1px solid #E8E6DF;border-radius:10px;padding:6px;min-width:200px;box-shadow:0 8px 24px rgba(0,0,0,.12);display:flex;flex-direction:column;gap:2px}
        .p-more-menu > button,.p-more-menu .p-col-wrap > button{width:100%;text-align:left;background:transparent!important;border:none!important}
        .p-more-menu > button:hover,.p-more-menu .p-col-wrap > button:hover{background:#F0F4FF!important}
        .p-ract{opacity:0;transition:opacity .15s;display:inline-flex;gap:6px;align-items:center}
        .prow:hover .p-ract,.prow:focus-within .p-ract{opacity:1}
        .p-ract a,.p-ract button{color:#1a1a2e;background:none;border:none;cursor:pointer;font-size:14px;text-decoration:none;padding:2px 4px}
        @media (prefers-reduced-motion: reduce){.p-root *{animation:none!important;transition:none!important}}
        @media(max-width:768px){.p-split{flex-direction:column!important}}
        /* Scrollable table body with sticky header */
        .p-tbl-scroll{overflow-y:auto;max-height:calc(100vh - var(--wp-admin--admin-bar--height,32px) - 258px)}
        .p-tbl-scroll table{border-collapse:collapse;width:100%}
        .p-tbl-scroll thead th{position:sticky;top:0;z-index:5;background:#FAFAF8;box-shadow:0 1px 0 #E8E6DF}
        .prow:hover td{background:#F8F9FF!important}
        .prow td{transition:background .1s}
        /* Fix 4: suppress WP admin bar Minimize button bleeding into layout */
        button[value="Minimize"],#wp-admin-bar-top-secondary .minimize{display:none!important}
        /* Fix 4: prevent panel from overflowing on small screens */
        @media(max-width:900px){.p-split .p-detail-panel{position:fixed;inset:var(--wp-admin--admin-bar--height,32px) 0 0 0;width:100%!important;max-width:100%!important;z-index:500}}
      `}</style>

      {/* WOW 4, 5 modals */}
      {showDraftPrev&&<DraftPreviewModal players={players} divisions={ALL_DIVISIONS} onClose={()=>setShowDraftPrev(false)}/>}
      {showInvite&&<RenewalInviteModal targets={inviteTargets} settings={renewSettings} onClose={()=>setShowInvite(false)} onSent={loadInvites}/>}
      {removing&&<RemovePlayerModal player={removing} onClose={()=>setRemoving(null)} onDone={afterRemove}/>}
      {showRemoved&&<RemovedModal onClose={()=>setShowRemoved(false)} onRestored={(d)=>{ reloadPlayers(); showToast(`↩ ${d?.name||"Player"} restored`); }}/>}
      {showDupes&&<DuplicateModal players={players} dismissed={dismissedDupes} onClose={()=>setShowDupes(false)}
        onMerge={async(keepId,removeId)=>{
          try{
            const res=await fetch(`${API}/players/merge`,{method:"POST",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify({keep_id:keepId,remove_id:removeId})});
            const d=await res.json().catch(()=>({}));
            if(!res.ok) return d?.error||d?.message||"Merge failed.";
            setPlayers(ps=>ps.filter(p=>p.id!==removeId));
            showToast("✓ Records merged");
            return "";
          }catch(e){ return "Network error — nothing was changed."; }
        }}
        onDismiss={async(a,b)=>{
          try{
            const res=await fetch(`${API}/players/not-duplicate`,{method:"POST",headers:{"X-WP-Nonce":NONCE,"Content-Type":"application/json"},body:JSON.stringify({a,b})});
            if(res.ok) setDismissedDupes(l=>[...l,Math.min(a,b)+"-"+Math.max(a,b)]);
          }catch{}
        }}/>}
      {showEmail&&<BatchEmailModal players={selectedIds.size>0?players.filter(p=>selectedIds.has(p.id)):filtered} onClose={()=>setShowEmail(false)} onSend={handleSendEmail}/>}
      {showExportLog&&<ExportLogModal onClose={()=>setShowExportLog(false)}/>}
      {showHealth&&<DivisionHealthModal players={players} onClose={()=>setShowHealth(false)} onShow={(div)=>{ clearFilters(); setScope("registered"); setFilterDiv(div); setShowHealth(false); }}/>}

      {/* #23 Shortcut card */}
      {showShortcuts&&(
        <div style={{ position:"fixed",inset:0,background:"rgba(0,0,0,.4)",zIndex:2000,display:"flex",alignItems:"center",justifyContent:"center" }} onClick={()=>setShowShortcuts(false)}>
          <div style={{ background:"#fff",borderRadius:14,padding:"24px",maxWidth:400,width:"90vw",boxShadow:"0 24px 60px rgba(0,0,0,.2)" }} onClick={e=>e.stopPropagation()}>
            <h2 style={{ fontFamily:"'Fraunces',serif",fontSize:18,fontWeight:700,color:"#1a1a2e",margin:"0 0 16px" }}>Keyboard shortcuts</h2>
            <label style={{ display:"flex",alignItems:"center",gap:8,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e",marginBottom:12 }}><input type="checkbox" checked={shortcutsOn} onChange={e=>setShortcutsOn(e.target.checked)}/> Single-key shortcuts on (/, ?, arrow keys)</label>
            {[["/ or Ctrl+F","Focus search"],["↑ ↓","Navigate rows"],["Enter","Open player drawer"],["Esc","Close drawer / clear"],["Ctrl+Z","Undo last change"],["?","Toggle this panel"]].map(([k,v])=>(
              <div key={k} style={{ display:"flex",justifyContent:"space-between",padding:"6px 0",borderBottom:"1px solid #F0EEE8" }}>
                <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",padding:"2px 8px",borderRadius:5,color:"#1a1a2e" }}>{k}</span>
                <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#555" }}>{v}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="p-split" style={{ display:"flex",height:"calc(100vh - var(--wp-admin--admin-bar--height, 32px))",overflow:"hidden" }}>

        {/* ── Table side ───────────────────────────────────────────────────── */}
        <div style={{ flex:1,overflowY:"auto",padding:`14px ${selected?20:84}px 20px 20px`,minWidth:0,maxWidth:selected?"none":1560,margin:selected?0:"0 auto" }}>

          {/* WOW 10: Offline banner */}
          {isOffline&&<div style={{ background:"#FEF3C7",border:"1px solid #FDE68A",borderRadius:8,padding:"8px 14px",marginBottom:10,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#92400E",fontWeight:500 }}>⚡ Offline mode — {offlineChanges>0?`${offlineChanges} change${offlineChanges!==1?"s":""} queued for sync`:"changes will sync when back online"}</div>}

          {loadError&&<div role="alert" style={{ background:"#FEF2F2",border:"1px solid #FCA5A5",borderRadius:8,padding:"10px 14px",marginBottom:10,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B",display:"flex",justifyContent:"space-between",gap:10,alignItems:"center" }}><span>{loadError}</span><button onClick={refreshNow} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#991B1B",color:"#fff",border:"none",padding:"5px 14px",borderRadius:6,cursor:"pointer" }}>Try again</button></div>}          {/* WOW 2: Live feed */}
          {liveCount!==null&&liveCount>players.length&&(
            <div style={{ background:"#E0F0FF",border:"1px solid #93C5FD",borderRadius:8,padding:"8px 14px",marginBottom:10,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1A4F8A",fontWeight:500,display:"flex",justifyContent:"space-between",alignItems:"center" }}>
              ← {liveCount-players.length} new registration{liveCount-players.length!==1?"s":""} detected
              <button onClick={()=>window.location.reload()} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#1A4F8A",color:"#fff",border:"none",padding:"3px 10px",borderRadius:4,cursor:"pointer" }}>Reload →</button>
            </div>
          )}

          {/* #13 capacity warnings */}
          {capWarnings.map(([div,n])=>(
            <div key={div} style={{ background:"#FEF2F2",border:"1px solid #FCA5A5",borderRadius:8,padding:"8px 14px",marginBottom:8,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#991B1B" }}>
              ⚠ {DIVISION_LABEL[div]||div} over capacity — {n} registered, cap is {capOf(div)}
              <a href="/wp-admin/admin.php?page=grsh-tm-alternates" style={{ marginLeft:8,color:"#991B1B",fontWeight:600 }}>Review alternates →</a>
            </div>
          ))}

          <SectionNav current="grsh-tm-players"/>          {/* Header */}
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:14,flexWrap:"wrap",gap:10 }}>
            <div>
              <div style={{ display:"inline-block",fontFamily:"'DM Mono',monospace",fontSize:11,fontWeight:500,letterSpacing:".1em",textTransform:"uppercase",background:"#1a1a2e",color:"#D4A017",padding:"3px 12px",borderRadius:99,marginBottom:6 }}>Season 2027</div>
              <h1 style={{ fontFamily:"'Fraunces',serif",fontSize:26,fontWeight:700,color:"#1a1a2e",margin:"0 0 3px",letterSpacing:"-.5px" }}>Players</h1>
              <p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:0 }}>
                Player pool · {regCount} registered{retCount>0&&` · ${retCount} returning`}{lastLoaded&&` · updated ${lastLoaded.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"})}`}
                <button onClick={refreshNow} disabled={refreshing} style={{ marginLeft:10,fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,cursor:"pointer" }}>{refreshing?"Refreshing...":"↻ Refresh"}</button>
                <button onClick={()=>setOverviewOpen(o=>!o)} aria-expanded={overviewOpen} style={{ marginLeft:6,fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,cursor:"pointer" }}>{overviewOpen?"Hide overview":"Show overview"}</button>
                {/* #24 empty state sync prompt */}
                {players.length===0&&<a href="#" style={{ marginLeft:8,color:"#1a1a2e",fontWeight:600 }}>Sync from WPForms →</a>}
              </p>
            </div>
            <div style={{ display:"flex",gap:7,alignItems:"center",flexWrap:"wrap" }}>
              {retCount>0&&<button onClick={()=>{ clearFilters(); setScope("returning"); }} title="Lists returning players who have not registered, ready to copy or export for Constant Contact" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:600,background:"#1a1a2e",color:"#D4A017",border:"none",padding:"8px 16px",borderRadius:8,cursor:"pointer" }}>Show {retCount} not yet registered</button>}
              {/* WOW 5 dupes */}
              {dupeCount>0&&<button onClick={()=>setShowDupes(true)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#FEF3C7",border:"1px solid #FDE68A",color:"#92400E",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>⧉ {dupeCount} possible duplicate{dupeCount!==1?"s":""}</button>}
              <div style={{ position:"relative" }}>
                <button onClick={()=>setShowMore(m=>!m)} aria-expanded={showMore} aria-haspopup="true" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>More ▾</button>
                {showMore&&<><div onClick={()=>setShowMore(false)} style={{ position:"fixed",inset:0,zIndex:150 }}/><div className="p-more-menu" onClick={e=>{ if(e.target.closest("button")&&!e.target.closest(".p-col-wrap")) setShowMore(false); }}>
              {inviteTargets.length>0&&<button onClick={()=>setShowInvite(true)} title="Sends email from WordPress with a personal registration link, separate from Constant Contact. You see a preview and must confirm." style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>✉ Send tracked invite from this plugin…</button>}
              <button onClick={()=>setShowExportLog(true)} title="Who downloaded or copied player contact details (administrators only)" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>🔒 Export log</button>
              <button onClick={()=>setShowHealth(true)} title="Fill, paid, goalies and sign-up pace for each division" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#1a1a2e",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>📊 Division health</button>
              {/* WOW 4 draft preview */}
              <button onClick={()=>setShowDraftPrev(true)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#EEF2FF",border:"1px solid #C7D2FE",color:"#1a1a2e",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>⬡ Draft preview</button>
              {/* WOW 6 email */}
              <button onClick={()=>setShowEmail(true)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#666",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>📧 Email</button>
              {/* #3 column toggle */}
              <div className="p-col-wrap" style={{ position:"relative" }}>
                <button onClick={()=>setShowColMenu(c=>!c)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#666",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>⊞ Columns</button>
                {showColMenu&&<div style={{ position:"absolute",top:"110%",right:0,background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,padding:"12px",zIndex:200,minWidth:160,boxShadow:"0 8px 24px rgba(0,0,0,.12)" }}>
                  {ALL_COLS.map(col=>(
                    <label key={col.k} style={{ display:"flex",alignItems:"center",gap:8,padding:"4px 0",cursor:"pointer",fontFamily:"'DM Mono',monospace",fontSize:12,color:"#555" }}>
                      <input type="checkbox" checked={visibleCols.includes(col.k)} onChange={()=>setVisibleCols(v=>v.includes(col.k)?v.filter(c=>c!==col.k):[...v,col.k])} />
                      {col.l}
                    </label>
                  ))}
                </div>}
              </div>
              {/* #8 jersey */}
              <button onClick={()=>setShowJersey(j=>!j)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:showJersey?"#1a1a2e":"#fff",color:showJersey?"#D4A017":"#666",border:`1px solid ${showJersey?"#1a1a2e":"#E8E6DF"}`,padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>🎽 Jerseys</button>
              {/* Export */}
              <button onClick={exportCSV} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#666",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>↓ Export CSV</button>
              <button onClick={()=>setShowRemoved(true)} title="Players removed from 2027 can be restored here" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#666",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>↩ Removed</button>
              {/* #23 shortcuts */}
              <button onClick={()=>setShowShortcuts(true)} aria-label="Keyboard shortcuts" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#5B6270",padding:"7px 10px",borderRadius:8,cursor:"pointer" }}>?</button></div></>}</div>
            </div>
          </div>

          {/* #8 Jersey view */}
          {showJersey&&(
            <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,padding:"14px 16px",marginBottom:12 }}>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginBottom:10 }}>Jersey size distribution ({filtered.length} filtered players)</div>
              <div style={{ display:"flex",gap:10,flexWrap:"wrap" }}>
                {Object.entries(jerseyView).sort().map(([size,n])=>(
                  <div key={size} style={{ background:"#F6F5F0",borderRadius:8,padding:"8px 14px",textAlign:"center" }}>
                    <div style={{ fontFamily:"'Fraunces',serif",fontSize:18,fontWeight:700,color:"#1a1a2e" }}>{n}</div>
                    <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>{size}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {overviewOpen&&<div className="p-overview"><div style={{ display:"flex",flexDirection:"column",gap:8,minWidth:0 }}>
            {cohortTotal>0&&<RenewalFunnel counts={funnelCounts} total={cohortTotal} active={funnel}
              onPick={(k)=>{setFunnel(k);setQueueKey("");setPage(1);}}
              onInvite={()=>setShowInvite(true)} inviteTargets={inviteTargets.length}/>}
          {/* #14 Pipeline */}
          {showPipeline&&<PipelineBar players={filtered.length<players.length?players:players} onStageClick={(st)=>setFilterStatus(f=>f===st?"":st)}/>}</div>

          {/* #19 Div capacity bars */}
          {!filterDiv&&(
            <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,padding:"10px 14px",marginBottom:8 }}>
              <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".08em",marginBottom:8 }}>Division capacity</div>
              <div style={{ display:"flex",gap:10,flexWrap:"wrap" }}>
                {ALL_DIVISIONS.map(div=>{
                  const inDiv=players.filter(p=>p.division_requested===div&&p.registered_this_season!==false);
                  const n=inDiv.length;
                  const nPaid=inDiv.filter(p=>p.payment_status==="paid").length;
                  const nG=inDiv.filter(p=>p.position==="goaltender").length;
                  const cv=capacityView(n,div,DIV_REG);
                  const col=cv.kind!=="draft"?"#6B7280":cv.over?"#991B1B":cv.pct>=85?"#92400E":"#166534";
                  const dc=divColor(div);
                  return (
                    <div key={div} role="button" tabIndex={0} aria-pressed={filterDiv===div} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); setFilterDiv(f=>f===div?"":div); } }} onClick={()=>setFilterDiv(f=>f===div?"":div)} title={cv.title}
                      style={{ flex:1,minWidth:80,cursor:"pointer",padding:"8px 10px",
                        background:filterDiv===div?dc.bg||"#F6F5F0":"#F6F5F0",borderRadius:8,
                        border:`1px solid ${filterDiv===div?dc.border||"#E8E6DF":"transparent"}` }}>
                      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:dc.color||"#888",textTransform:"uppercase",marginBottom:4 }}>{DIVISION_LABEL[div]||div}</div>
                      <div role="img" aria-label={`${n} registered, ${nPaid} paid`} style={{ height:6,background:"#E8E6DF",borderRadius:99,overflow:"hidden",marginBottom:4,position:"relative" }}>
                        <div style={{ position:"absolute",left:0,top:0,height:"100%",width:`${cv.pct}%`,background:col,opacity:.35,borderRadius:99,transition:"width .5s" }}/>
                        <div style={{ position:"absolute",left:0,top:0,height:"100%",width:`${DIV_REG.caps[div]>0?Math.min(100,Math.round(nPaid/DIV_REG.caps[div]*100)):0}%`,background:col,borderRadius:99,transition:"width .5s" }}/>
                      </div>
                      <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:col,fontWeight:500 }}>
                        {cv.text}{cv.kind==="draft"&&` · ${nPaid} paid`} {cv.over&&"⚠ over"}
                      </div>
                      {cv.kind==="draft"&&n>0&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:nG===0?"#991B1B":"#5B6270",marginTop:2 }}>Goalies: {nG}{nG===0&&" ⚠ none"}</div>}
                    </div>
                  );
                })}
              </div>
              {offListCount(players,ALL_DIVISIONS)>0&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#92400E",marginTop:8 }}>
                {offListCount(players,ALL_DIVISIONS)} registrant{offListCount(players,ALL_DIVISIONS)===1?"":"s"} asked for a division that is switched off in Settings.
              </div>}
            </div>
          )}

          </div>}

          {/* Attention queue: what needs a human today */}
          <AttentionQueue items={queueItems} activeKey={queueKey||(funnel?"funnel_"+funnel:"")}
            onAction={runQueueAction} onClear={()=>{setQueueKey("");setFunnel("");setPage(1);}} open={queueOpen} setOpen={setQueueOpen}/>

          {/* Scope switcher: who are we looking at? */}
          {retCount>0&&(
            <div role="tablist" aria-label="Player scope" style={{ display:"inline-flex",gap:2,background:"#EFEDE6",padding:3,borderRadius:10,marginBottom:12 }}>
              {[
                {k:"registered",label:`Registered ${CURRENT_YEAR}`,n:regCount},
                {k:"returning", label:"Returning (not yet registered)",n:retCount},
                {k:"all",       label:"All",n:players.length},
              ].map(t=>(
                <button key={t.k} role="tab" aria-selected={scope===t.k}
                  onClick={()=>{setScope(t.k);setPage(1);}}
                  style={{ fontFamily:"'DM Mono',monospace",fontSize:12,border:"none",cursor:"pointer",padding:"6px 14px",borderRadius:8,
                    background:scope===t.k?"#1a1a2e":"transparent",color:scope===t.k?"#D4A017":"#555" }}>
                  {t.label} <span style={{ opacity:.7 }}>{t.n}</span>
                </button>
              ))}
            </div>
          )}



          <div role="group" aria-label="Quick filters" style={{ display:"flex",gap:10,marginBottom:14,flexWrap:"wrap" }}>
            {[
              {label:"Showing",  val:stats.total,    color:"#1a1a2e", on:false, filter:null},
              {label:"Paid",     val:stats.paid,     color:"#166534", on:filterPayment==="paid",    filter:()=>setFilterPayment(f=>f==="paid"?"":"paid")},
              {label:"Unpaid",   val:stats.unpaid,   color:"#92400E", on:filterPayment==="pending", filter:()=>setFilterPayment(f=>f==="pending"?"":"pending")},
              {label:"Waived",   val:stats.waived,   color:"#4C1D95", on:filterPayment==="waived",  filter:()=>setFilterPayment(f=>f==="waived"?"":"waived")},
              {label:"Subs",     val:stats.subs,     color:"#4C1D95", on:filterType==="sub",        filter:()=>setFilterType(f=>f==="sub"?"":"sub")},
              {label:"Goalies",  val:stats.goalies,  color:"#1E3A8A", on:filterPos==="goaltender",  filter:()=>setFilterPos(f=>f==="goaltender"?"":"goaltender")},
              {label:"Warnings", val:stats.warnings, color:"#991B1B", on:filterWarn,                filter:()=>setFilterWarn(w=>!w)},
            ].map(chip=>{
              const Tag=chip.filter?"button":"div";
              return (
                <Tag key={chip.label} type={chip.filter?"button":undefined} onClick={chip.filter||undefined} aria-pressed={chip.filter?chip.on:undefined}
                  title={chip.filter?(chip.on?"Click to remove this filter":"Click to filter the list"):undefined}
                  style={{ display:"flex",alignItems:"center",gap:8,background:chip.on?"#1a1a2e":"#fff",border:`1px solid ${chip.on?"#1a1a2e":"#E8E6DF"}`,borderRadius:99,padding:"5px 14px",cursor:chip.filter?"pointer":"default",userSelect:"none",transition:"background .12s" }}>
                  <span style={{ fontFamily:"'Fraunces',serif",fontSize:16,fontWeight:700,color:chip.on?"#D4A017":chip.color,lineHeight:1 }}>{chip.val}</span>
                  <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:chip.on?"#D4A017":"#5B6270",textTransform:"uppercase",letterSpacing:".07em" }}>{chip.label}</span>
                </Tag>
              );
            })}
          </div>

          {/* Saved views (kept in this browser) */}
          <div style={{ display:"flex",gap:6,flexWrap:"wrap",marginBottom:10,alignItems:"center" }}>
            {savedViews.map(v=>{
              const custom=!DEFAULT_VIEWS.some(d=>d.name===v.name);
              const on=activeView===v.name;
              return (
                <span key={v.name} style={{ display:"inline-flex",alignItems:"center",background:on?"#1a1a2e":"#fff",border:`1px solid ${on?"#1a1a2e":"#E8E6DF"}`,borderRadius:99 }}>
                  <button onClick={()=>applyView(v)} aria-pressed={on} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,padding:"3px 12px",background:"transparent",border:"none",cursor:"pointer",color:on?"#D4A017":"#5B6270" }}>{v.name}</button>
                  {custom&&<button onClick={()=>{ if(window.confirm(`Delete the saved view "${v.name}"?`)){ setSavedViews(vs=>vs.filter(x=>x.name!==v.name)); if(activeView===v.name) setActiveView(null); } }} aria-label={`Delete saved view ${v.name}`} title="Delete this view" style={{ background:"transparent",border:"none",cursor:"pointer",padding:"0 8px 0 0",fontSize:12,color:on?"#D4A017":"#5B6270" }}>✕</button>}
                </span>
              );
            })}
            <button onClick={()=>setShowSaveView(s=>!s)} title="Saves the dropdown and chip filters you have on now. Views stay in this browser only." style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px dashed #5B6270",color:"#1a1a2e",padding:"3px 12px",borderRadius:99,cursor:"pointer" }}>+ Save current filters as a view</button>
            {showSaveView&&(
              <div style={{ display:"flex",gap:6,alignItems:"center" }}>
                <input value={newViewName} onChange={e=>setNewViewName(e.target.value)} aria-label="View name" placeholder="View name" style={{ ...inputS,width:170 }}/>
                <button onClick={()=>{ const name=newViewName.trim(); if(!name) return; if(savedViews.some(v=>v.name===name)){ showToast("A view with that name already exists"); return; } setSavedViews(vs=>[...vs,{name,filters:{filterDiv,filterPos,filterStatus,filterPayment,filterType,filterWarn}}]); setShowSaveView(false); setNewViewName(""); setActiveView(name); showToast("✓ View saved in this browser"); }} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#1a1a2e",color:"#D4A017",border:"none",padding:"5px 12px",borderRadius:6,cursor:"pointer" }}>Save</button>
              </div>
            )}
          </div>

          {/* Filter bar */}
          <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,padding:"10px 14px",marginBottom:8 }}>
            {/* WOW 1: NL search */}
            <div style={{ display:"flex",gap:8,alignItems:"center",marginBottom:10 }}>
              <div style={{ position:"relative",flex:1 }}>
                <span style={{ position:"absolute",top:8,left:10,color:"#5B6270",fontSize:14,pointerEvents:"none" }}>⌕</span>
                <input ref={searchRef} aria-label="Search players" type="text" value={search}
                  onChange={e=>{setSearch(e.target.value);setPage(1);setShowNLHint(isNL&&e.target.value.length>2);}}
                  placeholder={isNL?"Try: Gold Open wingers who haven't paid…":"Search name, email, tier… (press /)"}
                  style={{ fontFamily:"'DM Mono',monospace",fontSize:12,width:"100%",
                    background:isNL?"#EEF2FF":"#F6F5F0",
                    border:`1px solid ${isNL?"#C7D2FE":"#E8E6DF"}`,borderRadius:8,
                    padding:"8px 10px 8px 30px",color:"#333",outline:"none" }}/>
              </div>
              {/* NL toggle — WOW 1 */}
              <button onClick={()=>{setIsNL(n=>!n);setSearch("");}} aria-pressed={isNL} title="Plain-language search, for example: Gold Open wingers who haven't paid. It runs inside this page. Nothing is sent anywhere."
                style={{ fontFamily:"'DM Mono',monospace",fontSize:11,fontWeight:500,padding:"8px 12px",borderRadius:8,cursor:"pointer",whiteSpace:"nowrap",background:isNL?"#1a1a2e":"#F6F5F0",color:isNL?"#D4A017":"#888",border:`1px solid ${isNL?"#1a1a2e":"#E8E6DF"}` }}>
                {isNL?"🧠 Smart: on":"🧠 Smart: off"}
              </button>
              {activeFilters>0&&<button onClick={clearFilters} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#FEE2E2",border:"1px solid #FCA5A5",color:"#991B1B",padding:"7px 12px",borderRadius:8,cursor:"pointer" }}>Clear {activeFilters}</button>}
            </div>

            {isNL&&search&&(()=>{ const u=nlExplain(search); return <div role="status" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e",background:"#EEF2FF",border:"1px solid #C7D2FE",borderRadius:6,padding:"4px 10px",marginBottom:8 }}>{u.length?<>Understood as: {u.map((x,i)=><strong key={i} style={{ marginRight:8 }}>{x}</strong>)}<span style={{ color:"#5B6270" }}>(worked out in your browser, no AI service)</span></>:"No rules recognised, so this is searching names and emails as plain text."}</div>; })()}
            {/* NL suggestions — WOW 1 */}
            {isNL&&!search&&(
              <div style={{ display:"flex",gap:6,flexWrap:"wrap",marginBottom:8 }}>
                {NL_SUGGESTIONS.map(s=>(
                  <button key={s} onClick={()=>{setSearch(s);setPage(1);}} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#555",padding:"4px 10px",borderRadius:99,cursor:"pointer" }}>{s}</button>
                ))}
              </div>
            )}

            {/* Filter dropdowns */}
            <div style={{ display:"flex",gap:10,flexWrap:"wrap",alignItems:"flex-end" }}>
              {[
                {label:"Division",val:filterDiv,  set:setFilterDiv, counts:cnt.div,  opts:ALL_DIVISIONS.map(d=>({value:d,label:DIVISION_LABEL[d]}))},
                {label:"Position",val:filterPos,  set:setFilterPos, counts:cnt.pos,  opts:ALL_POSITIONS.map(p=>({value:p,label:POSITION_LABEL[p]}))},
                {label:"Status",  val:filterStatus,set:setFilterStatus, counts:cnt.status,opts:ALL_STATUSES.map(s=>({value:s,label:s.replace(/_/g," ")}))},
                {label:"Payment", val:filterPayment,set:setFilterPayment, counts:cnt.pay,opts:ALL_PAYMENTS.map(p=>({value:p,label:p}))},
                {label:"Type",    val:filterType, set:setFilterType, counts:cnt.type,  opts:[{value:"primary",label:"Primary"},{value:"sub",label:"Sub"}]},
              ].map(f=>(
                <div key={f.label} style={{ display:"flex",flexDirection:"column",gap:3 }}>
                  <label style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em" }}>{f.label}</label>
                  <select value={f.val} onChange={e=>{f.set(e.target.value);setPage(1);}} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",border:"1px solid #E8E6DF",borderRadius:6,padding:"5px 8px",color:"#333",outline:"none",minWidth:100 }}>
                    <option value="">All</option>
                    {f.opts.map(o=><option key={o.value} value={o.value}>{o.label} ({f.counts?.[o.value]||0})</option>)}
                  </select>
                </div>
              ))}
              <div style={{ display:"flex",flexDirection:"column",gap:3 }}>
                <label style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em" }}>Warnings</label>
                <button onClick={()=>setFilterWarn(w=>!w)} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,padding:"5px 10px",borderRadius:6,cursor:"pointer",background:filterWarn?"#FEF2F2":"#F6F5F0",color:filterWarn?"#991B1B":"#888",border:`1px solid ${filterWarn?"#FCA5A5":"#E8E6DF"}` }}>⚠ Only</button>
              </div>
            </div>

            {/* #17 Filter breadcrumbs */}
            {activeFilters>0&&(
              <div style={{ display:"flex",gap:6,flexWrap:"wrap",marginTop:8 }}>
                {filterDiv&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#EEF2FF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,display:"flex",alignItems:"center",gap:4 }}>Division: {DIVISION_LABEL[filterDiv]}<button onClick={()=>setFilterDiv("")} style={{ background:"none",border:"none",cursor:"pointer",padding:"0 0 0 4px",color:"#5B6270",fontSize:12 }}>✕</button></span>}
                {filterPos&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#EEF2FF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,display:"flex",alignItems:"center",gap:4 }}>Position: {POSITION_LABEL[filterPos]}<button onClick={()=>setFilterPos("")} style={{ background:"none",border:"none",cursor:"pointer",padding:"0 0 0 4px",color:"#5B6270",fontSize:12 }}>✕</button></span>}
                {filterStatus&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#EEF2FF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,display:"flex",alignItems:"center",gap:4 }}>Status: {filterStatus.replace(/_/g," ")}<button onClick={()=>setFilterStatus("")} style={{ background:"none",border:"none",cursor:"pointer",padding:"0 0 0 4px",color:"#5B6270",fontSize:12 }}>✕</button></span>}
                {filterPayment&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#EEF2FF",color:"#1a1a2e",padding:"2px 10px",borderRadius:99,display:"flex",alignItems:"center",gap:4 }}>Payment: {filterPayment}<button onClick={()=>setFilterPayment("")} style={{ background:"none",border:"none",cursor:"pointer",padding:"0 0 0 4px",color:"#5B6270",fontSize:12 }}>✕</button></span>}
                {filterWarn&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#FEF2F2",color:"#991B1B",padding:"2px 10px",borderRadius:99,display:"flex",alignItems:"center",gap:4 }}>Warnings only<button onClick={()=>setFilterWarn(false)} style={{ background:"none",border:"none",cursor:"pointer",padding:"0 0 0 4px",color:"#991B1B",fontSize:12 }}>✕</button></span>}
              </div>
            )}
          </div>

          {(search||filterDiv||filterPos||filterStatus||filterPayment||filterType||filterWarn||funnel||queueKey)&&filtered.length>0&&(()=>{
            const em=recipientEmails(filtered);
            const noEmail=filtered.length-em.length;
            const btn={ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #C7D2FE",color:"#1a1a2e",padding:"4px 12px",borderRadius:6,cursor:"pointer" };
            return (
              <div role="region" aria-label="Actions for these results" style={{ display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",padding:"8px 12px",marginBottom:8,background:"#F5F7FF",border:"1px solid #C7D2FE",borderRadius:8,fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e" }}>
                <span><strong>{filtered.length}</strong> player{filtered.length!==1?"s":""} match · <strong>{em.length}</strong> email address{em.length!==1?"es":""}{noEmail>0&&` (${noEmail} with no email or sharing one)`}. Nothing is sent from here.</span>
                <button style={btn} onClick={()=>setSelectedIds(new Set(filtered.map(p=>p.id)))}>Select all {filtered.length}</button>
                <button style={btn} onClick={()=>{ logExport("emails_copied",filtered); try{ navigator.clipboard?.writeText(em.join(", ")); showToast(`Copied ${em.length} address${em.length!==1?"es":""}. Nothing was sent.`); }catch{ showToast("Could not copy"); } }}>Copy emails</button>
                <button style={btn} onClick={()=>{ setSelectedIds(new Set(filtered.map(p=>p.id))); setShowEmail(true); }}>Draft email to these {filtered.length}…</button>
              </div>
            );
          })()}

          {/* Bulk bar */}
          {selectedIds.size>0&&(
            <div style={{ display:"flex",alignItems:"center",gap:10,padding:"9px 12px",marginBottom:8,background:"#EEF2FF",border:"1px solid #C7D2FE",borderRadius:8,flexWrap:"wrap" }}>
              <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#1a1a2e",fontWeight:500 }}>{selectedIds.size} selected</span>
              {selectedIds.size===paginated.length&&filtered.length>paginated.length&&<button onClick={()=>setSelectedIds(new Set(filtered.map(p=>p.id)))} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #C7D2FE",color:"#1a1a2e",padding:"3px 10px",borderRadius:5,cursor:"pointer" }}>Select all {filtered.length} that match</button>}
              <div style={{ display:"flex",gap:6 }}>
                {["approved","draft_eligible","assigned","withdrawn"].map(st=>(
                  <button key={st} onClick={()=>bulkUpdateStatus(st)} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#1a1a2e",color:"#D4A017",border:"none",padding:"4px 10px",borderRadius:5,cursor:"pointer" }}>→ {st.replace(/_/g," ")}</button>
                ))}
                <button onClick={()=>setShowEmail(true)} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#E0F0FF",color:"#1A4F8A",border:"1px solid #93C5FD",padding:"4px 10px",borderRadius:5,cursor:"pointer" }}>📧 Email selected</button>
              </div>
              <button onClick={()=>setSelectedIds(new Set())} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"transparent",border:"1px solid #C7D2FE",color:"#666",padding:"4px 10px",borderRadius:5,cursor:"pointer",marginLeft:"auto" }}>✕ Clear</button>
            </div>
          )}

          {/* Results */}
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8 }}>
            <span role="status" aria-live="polite" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270" }}>
              Showing <strong>{filtered.length?(page-1)*pageSize+1:0}–{Math.min(page*pageSize,filtered.length)}</strong> of <strong>{filtered.length}</strong> players
              {filtered.length<players.length&&<span style={{ color:"#5B6270" }}> · {players.length-filtered.length} hidden by {scope!=="all"?"scope/filters":"filters"}</span>}
            </span>
            {(queueKey||funnel)&&filtered.length>0&&!selected&&<button onClick={()=>setSelected(filtered[0])} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#1a1a2e",color:"#D4A017",border:"none",padding:"4px 12px",borderRadius:6,cursor:"pointer" }}>Review next ({filtered.length} left) →</button>}
            {selected&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>↑↓ navigate · Esc close</span>}
          </div>

          {/* Table */}
          <div style={{ background:"#fff",border:"1px solid #E8E6DF",borderRadius:12,overflow:"hidden",marginBottom:10 }}>
            <div className="p-tbl-scroll">
            <table style={{ width:"100%",borderCollapse:"collapse" }}>
              <thead>
                <tr>
                  <th style={TH} onClick={()=>{ if(paginated.length===selectedIds.size)setSelectedIds(new Set()); else setSelectedIds(new Set(paginated.map(p=>p.id))); }}>
                    <input type="checkbox" aria-label="Select all players on this page" checked={selectedIds.size===paginated.length&&paginated.length>0} readOnly style={{ cursor:"pointer" }}/>
                  </th>
                  {visibleCols.includes("player")&&<th style={TH} onClick={()=>handleSort("last_name")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("last_name"); } }} tabIndex={0} aria-sort={sortKey==="last_name"?(sortDir==="asc"?"ascending":"descending"):"none"}>Player <SortIcon k="last_name"/></th>}
                  {visibleCols.includes("division")&&<th style={TH} onClick={()=>handleSort("division_requested")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("division_requested"); } }} tabIndex={0} aria-sort={sortKey==="division_requested"?(sortDir==="asc"?"ascending":"descending"):"none"}>Division <SortIcon k="division_requested"/></th>}
                  {visibleCols.includes("position")&&<th style={TH} onClick={()=>handleSort("position")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("position"); } }} tabIndex={0} aria-sort={sortKey==="position"?(sortDir==="asc"?"ascending":"descending"):"none"}>Position <SortIcon k="position"/></th>}
                  {visibleCols.includes("tier")&&<th style={TH} onClick={()=>handleSort("skill_tier_reported")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("skill_tier_reported"); } }} tabIndex={0} aria-sort={sortKey==="skill_tier_reported"?(sortDir==="asc"?"ascending":"descending"):"none"}>Tier <SortIcon k="skill_tier_reported"/></th>}
                  {visibleCols.includes("score")&&<th style={{ ...TH,background:"rgba(26,26,46,.04)" }} onClick={()=>handleSort("score")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("score"); } }} tabIndex={0} aria-sort={sortKey==="score"?(sortDir==="asc"?"ascending":"descending"):"none"}>Score <SortIcon k="score"/></th>}
                  {visibleCols.includes("age")&&<th style={TH} onClick={()=>handleSort("age")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("age"); } }} tabIndex={0} aria-sort={sortKey==="age"?(sortDir==="asc"?"ascending":"descending"):"none"}>Age <SortIcon k="age"/></th>}
                  {visibleCols.includes("type")&&<th style={TH}>Type</th>}
                  {visibleCols.includes("payment")&&<th style={TH} onClick={()=>handleSort("payment_status")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("payment_status"); } }} tabIndex={0} aria-sort={sortKey==="payment_status"?(sortDir==="asc"?"ascending":"descending"):"none"}>Payment <SortIcon k="payment_status"/></th>}
                  {visibleCols.includes("status")&&<th style={TH} onClick={()=>handleSort("status")} onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); handleSort("status"); } }} tabIndex={0} aria-sort={sortKey==="status"?(sortDir==="asc"?"ascending":"descending"):"none"}>Status <SortIcon k="status"/></th>}
                  <th style={TH}/>
                </tr>
              </thead>
              <tbody>
                {loading&&[1,2,3,4,5].map(i=><SkeletonRow key={i}/>)}
                {!loading&&filtered.length===0&&(
                  <tr><td colSpan={12} style={{ padding:"60px 24px",textAlign:"center" }}>
                    <div style={{ fontSize:32,marginBottom:10 }}>{activeFilters||search?"🔍":"🏒"}</div>
                    <p style={{ fontFamily:"'Fraunces',serif",fontSize:17,fontWeight:700,color:"#1a1a2e",margin:"0 0 6px" }}>
                      {activeFilters||search?"No players match these filters":"No players registered yet"}
                    </p>
                    <p style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",margin:"0 0 16px" }}>
                      {activeFilters||search?"Try adjusting your filters or search.":"Sync from WPForms to load registrations — check Settings for the Form ID."}
                    </p>
                    {(activeFilters||search)?<button onClick={clearFilters} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#1a1a2e",color:"#D4A017",border:"none",padding:"8px 20px",borderRadius:8,cursor:"pointer" }}>Clear filters</button>
                    :<a href="/wp-admin/admin.php?page=grsh-tm-dashboard" style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#1a1a2e",color:"#D4A017",padding:"8px 20px",borderRadius:8,textDecoration:"none" }}>Go to Dashboard</a>}
                  </td></tr>
                )}

                {!loading&&paginated.map(p=>{
                  const tier=p.skill_tier_assigned||p.skill_tier_reported;
                  const tc=TIER_COLOR(tier);
                  const dc=divColor(p.division_requested);
                  const pos=positionsOf(p);
                  const payc=PAYMENT_COLOR[p.payment_status]||{};
                  const sc=STATUS_COLOR[p.status]||{};
                  const isSelected=selected?.id===p.id;
                  const isChecked=selectedIds.has(p.id);
                  const score=computeScore(p.skill_tier_reported,p.years_experience,p.committee_score_adjustment);
                  // #9 age eligibility check (45A requires 45+)
                  const ageWarning=p.division_requested==="45a"&&p.age&&p.age<45;

                  return (
                    <tr key={p.id} className="prow" tabIndex={0}
                      onMouseEnter={()=>setHoveredRow(p.id)} onMouseLeave={()=>setHoveredRow(null)}
                      onClick={()=>{ setSelected(p); setInlineTierRow(null); }}
                      onKeyDown={e=>e.key==="Enter"&&setSelected(p)}
                      style={{ background:isSelected?"#EEF2FF":p.sandbagging_flag?"#FFFBEB":"transparent",
                        borderLeft:`3px solid ${isSelected?"#1a1a2e":p.sandbagging_flag?"#F59E0B":(p.registered_this_season!==false&&p.payment_status==="pending")?"#FDE68A":"transparent"}`,
                        cursor:"pointer",transition:"background .1s" }}>

                      <td style={TD} onClick={e=>{ e.stopPropagation(); setSelectedIds(prev=>{const n=new Set(prev);n.has(p.id)?n.delete(p.id):n.add(p.id);return n;}); }}>
                        <input type="checkbox" aria-label={`Select ${p.first_name} ${p.last_name}`} checked={isChecked} onChange={()=>{}} style={{ cursor:"pointer" }}/>
                      </td>

                      {visibleCols.includes("player")&&<td style={TD}>
                        <div style={{ display:"flex",alignItems:"center",gap:8 }}>
                          <div style={{ width:24,height:24,borderRadius:"50%",background:isSelected?"#1a1a2e":"#2D2D44",color:"#D4A017",display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Mono',monospace",fontSize:11,fontWeight:500,flexShrink:0 }}>
                            {p.first_name[0]}{p.last_name[0]}
                          </div>
                          <div>
                            <div style={{ fontFamily:"'Fraunces',serif",fontSize:13,fontWeight:600,color:"#1a1a2e",display:"flex",alignItems:"center",gap:4,whiteSpace:"nowrap" }}>
                              {p.first_name} {p.last_name}
                              {isWarn(p)&&<span role="img" aria-label={`Warning: ${warnReasons(p).join(", ")}`} title={warnReasons(p).join(" · ")} style={{ fontSize:12,color:"#B91C1C" }}>⚠</span>}
                              {p.registered_this_season!==false&&p.payment_status==="pending"&&<span role="img" aria-label="Payment pending" title="Payment pending" style={{ fontSize:12,fontWeight:700,color:"#92400E" }}>$</span>}
                              {p.skill_tier_assigned&&<span style={{ fontSize:11,color:"#9333EA" }}>✎</span>}
                              {/* #7 returning badge */}
                              <ReturningBadge seasons={p.returning_seasons}/>
                              {/* #21 history indicator */}
                              {p.history_seasons>0&&<HistoryDot seasons={p.history_seasons}/>}
                              {/* #6 copy email on hover */}
                              {hoveredRow===p.id&&<CopyBtn value={p.email} label="email"/>}
                            </div>
                            <div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",marginTop:1 }}>{p.email}</div>
                            {/historical import/i.test(p.notes||"")&&<span title="This record was created by the historical import, not by a registration form. Check it is a real 2027 registration." style={{ display:"inline-block",marginTop:2,fontFamily:"'DM Mono',monospace",fontSize:11,background:"#EDE9FE",color:"#4C1D95",padding:"0 6px",borderRadius:4 }}>Imported record</span>}
                            {/* #6 notes indicator */}
                            {p.notes&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#9333EA",marginTop:1 }}>📝 {p.notes.slice(0,30)}{p.notes.length>30?"…":""}</div>}
                          </div>
                        </div>
                      </td>}

                      {visibleCols.includes("division")&&<td style={TD}>
                        {dc.bg?<Pill {...dc} small>{DIVISION_LABEL[p.division_requested]||"—"}</Pill>
                          :p.last_played_division&&DIVISION_LABEL[p.last_played_division]
                            ?<span data-testid="last-played-division" title={`Last played in ${DIVISION_LABEL[p.last_played_division]}${p.last_played_year?` (${p.last_played_year})`:""}. Not a 2027 sign-up.`}
                               style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",fontStyle:"italic" }}>
                               {DIVISION_LABEL[p.last_played_division]}{p.last_played_year?` ’${String(p.last_played_year).slice(-2)}`:""}<span style={{ fontStyle:"normal",marginLeft:4,fontSize:10,opacity:.8 }}>last played</span>
                             </span>
                            :<span style={{ color:"#5B6270",fontSize:12 }}>—</span>}
                        {ageWarning&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#991B1B",marginTop:2 }}>⚠ Age {p.age} — 45A requires 45+</div>}
                      </td>}

                      {visibleCols.includes("position")&&<td style={TD}>
                        {pos.length?<div style={{ display:"flex",gap:4,flexWrap:"wrap" }} title={!p.position?"Positions this sub can play (from the form)":undefined}>{pos.map(x=><Pill key={x} {...POSITION_COLOR[x]} small>{POSITION_LABEL[x]}</Pill>)}</div>:<span style={{ color:"#5B6270",fontSize:12 }}>—</span>}
                      </td>}

                      {/* #15 inline tier edit */}
                      {visibleCols.includes("tier")&&<td style={TD} onClick={e=>{e.stopPropagation();setInlineTierRow(inlineTierRow===p.id?null:p.id);}}>
                        {inlineTierRow===p.id?(
                          <div style={{ position:"relative" }} onClick={e=>e.stopPropagation()}>
                            <div style={{ position:"absolute",top:"100%",left:0,zIndex:100,background:"#fff",border:"1px solid #E8E6DF",borderRadius:10,padding:"10px",boxShadow:"0 8px 24px rgba(0,0,0,.12)",minWidth:180 }}>
                              <TierScale value={tier} onChange={(t)=>saveInlineTier(p,t)}/>
                              <button onClick={()=>setInlineTierRow(null)} style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"#F6F5F0",border:"1px solid #E8E6DF",color:"#5B6270",padding:"4px 10px",borderRadius:5,cursor:"pointer",marginTop:8,width:"100%" }}>Cancel</button>
                            </div>
                          </div>
                        ):null}
                        <div style={{ display:"flex",flexDirection:"column",gap:2 }}>
                          <div style={{ display:"flex",alignItems:"center",gap:4 }}>
                            <span title={`Tier ${tier||"none"}. Self-reported: ${p.skill_tier_reported||"none"}${p.skill_tier_assigned?`. Committee override: ${p.skill_tier_assigned}`:""}. A is the highest skill, R the lowest.`}><Pill {...tc} small>{tier||"—"}</Pill></span>
                            {/* #27 always-visible edit hint */}
                            <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:hoveredRow===p.id?"#1a1a2e":"#5B6270",cursor:"pointer",transition:"color .15s" }} title="Click to override tier">✎</span>
                          </div>
                          {p.skill_tier_assigned&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#9333EA" }}>was {p.skill_tier_reported}</span>}
                        </div>
                      </td>}

                      {/* #5 score spark */}
                      {visibleCols.includes("score")&&<td style={{ ...TD,background:"rgba(26,26,46,.02)" }}>
                        <div style={{ display:"flex",flexDirection:"column",gap:3 }}>
                          <ScoreBar score={score} min={scoreRange.min} max={scoreRange.max}/>
                          {(p.committee_score_adjustment||0)!==0&&<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:p.committee_score_adjustment>0?"#166534":"#991B1B" }}>{p.committee_score_adjustment>0?"+":""}{p.committee_score_adjustment} adj</span>}
                          <button style={{ fontFamily:"'DM Mono',monospace",fontSize:11,background:"transparent",border:`1px solid ${hoveredRow===p.id?"#D1D5DB":"transparent"}`,color:hoveredRow===p.id?"#6B7280":"transparent",padding:"1px 6px",borderRadius:3,cursor:"pointer",transition:"all .15s" }}
                            onClick={e=>{e.stopPropagation();setEditingAdj(p);}} title="Adjust draft score">✏ adjust</button>
                        </div>
                      </td>}

                      {/* #9 age with eligibility */}
                      {visibleCols.includes("age")&&<td style={TD}>
                        <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:ageWarning?"#991B1B":(!p.age&&p.registered_this_season!==false)?"#92400E":"#555",fontWeight:ageWarning?600:400 }}>{p.age||(p.registered_this_season!==false?"missing":"—")}</span>
                      </td>}

                      {visibleCols.includes("type")&&<td style={TD}>
                        {p.player_type==="sub"?<Pill bg="#EDE9FE" color="#4C1D95" small>Sub</Pill>:<span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>Primary</span>}
                      </td>}

                      {/* #18 payment with hierarchy */}
                      {visibleCols.includes("payment")&&<td style={TD}>
                        {p.registered_this_season===false
                          ? <span title={p.last_played_year?`Played and paid in ${p.last_played_year}. ${CURRENT_YEAR} registration not open or not yet submitted.`:"Not registered for this season"}
                              style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:p.last_played_year?"#4B5563":"#5B6270",background:"#F3F4F6",padding:"2px 8px",borderRadius:99,whiteSpace:"nowrap" }}>
                              {p.last_played_year?`✓ Paid ’${String(p.last_played_year).slice(-2)}`:"—"}
                            </span>
                          : <Pill {...payc} small>{p.payment_status||"—"}</Pill>}
                        {p.comms?.some(c=>c.toLowerCase().includes("payment"))&&<div style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",marginTop:2 }}>reminded</div>}
                      </td>}

                      {visibleCols.includes("status")&&<td style={TD}>
                        <Pill {...sc} small>{p.registered_this_season===false?`${invites[p.id]?(invites[p.id].opened_at?"opened invite":"invited"):"returning"}${p.last_played_year?` · played ’${String(p.last_played_year).slice(-2)}`:""}`:(p.status||"unknown").replace(/_/g," ")}</Pill>
                      </td>}

                      {/* Row arrow on hover */}
                      <td style={{ ...TD,width:90,textAlign:"right",whiteSpace:"nowrap" }}><span className="p-ract"><a href={`mailto:${p.email}`} onClick={e=>e.stopPropagation()} title="Email this player" aria-label={`Email ${p.first_name} ${p.last_name}`}>✉</a>{p.registered_this_season!==false&&<button onClick={e=>{ e.stopPropagation(); setRemoving(p); }} title="Remove from 2027 (you can undo)" aria-label={`Remove ${p.first_name} ${p.last_name}`}>🗑</button>}<span aria-hidden="true" style={{ color:"#5B6270" }}>→</span></span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            </div>{/* end p-tbl-scroll */}
          </div>

          {/* Pagination */}
          {!loading&&filtered.length>25&&(()=>{
            const nums=[]; const add=(n)=>nums.push(n);
            for(let i=1;i<=totalPages;i++){ if(i===1||i===totalPages||Math.abs(i-page)<=1) add(i); else if(nums[nums.length-1]!=="…") add("…"); }
            return (
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"8px 4px",gap:12,flexWrap:"wrap" }}>
              <label style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"#5B6270",display:"flex",alignItems:"center",gap:6 }}>
                Rows per page
                <select value={pageSize} onChange={e=>{setPageSize(Number(e.target.value));setPage(1);}}
                  style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#F6F5F0",border:"1px solid #E8E6DF",borderRadius:6,padding:"4px 6px" }}>
                  {[25,50,100,250].map(n=><option key={n} value={n}>{n}</option>)}
                </select>
              </label>
              <nav aria-label="Pagination" style={{ display:"flex",gap:4,alignItems:"center" }}>
                <button style={{ ...pageBtn,opacity:page===1?0.4:1 }} disabled={page===1} onClick={()=>setPage(1)} aria-label="First page">«</button>
                <button style={{ ...pageBtn,opacity:page===1?0.4:1 }} disabled={page===1} onClick={()=>setPage(p=>p-1)}>← Prev</button>
                {nums.map((n,i)=> n==="…"
                  ? <span key={"e"+i} style={{ color:"#5B6270",padding:"0 4px" }}>…</span>
                  : <button key={n} aria-current={n===page?"page":undefined} onClick={()=>setPage(n)}
                      style={{ ...pageBtn,padding:"6px 10px",background:n===page?"#1a1a2e":"#fff",color:n===page?"#D4A017":"#555" }}>{n}</button>)}
                <button style={{ ...pageBtn,opacity:page===totalPages?0.4:1 }} disabled={page===totalPages} onClick={()=>setPage(p=>p+1)}>Next →</button>
                <button style={{ ...pageBtn,opacity:page===totalPages?0.4:1 }} disabled={page===totalPages} onClick={()=>setPage(totalPages)} aria-label="Last page">»</button>
              </nav>
            </div>);
          })()}

        </div>{/* end table side */}

        {/* Detail panel */}
        {selected&&(
          <div className="p-detail-panel" style={{ width:440,minWidth:320,maxWidth:"40vw",borderLeft:"1px solid #E8E6DF",background:"#fff",height:"100%",overflowY:"auto",flexShrink:0,display:"flex",flexDirection:"column" }}>
            {/* Prev/Next navigator — so you can move between players without closing */}
            <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",padding:"6px 12px",background:"#FAFAF8",borderBottom:"1px solid #F0EEE8",flexShrink:0 }}>
              <span style={{ fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270" }}>
                {filtered.findIndex(p=>p.id===selected.id)+1} of {filtered.length}
              </span>
              <div style={{ display:"flex",gap:4 }}>
                <button
                  disabled={filtered.findIndex(p=>p.id===selected.id)===0}
                  onClick={()=>{ const idx=filtered.findIndex(p=>p.id===selected.id); if(idx>0)setSelected(filtered[idx-1]); }}
                  style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#555",padding:"3px 10px",borderRadius:6,cursor:"pointer",opacity:filtered.findIndex(p=>p.id===selected.id)===0?0.35:1 }}>↑ Prev</button>
                <button
                  disabled={filtered.findIndex(p=>p.id===selected.id)===filtered.length-1}
                  onClick={()=>{ const idx=filtered.findIndex(p=>p.id===selected.id); if(idx<filtered.length-1)setSelected(filtered[idx+1]); }}
                  style={{ fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#555",padding:"3px 10px",borderRadius:6,cursor:"pointer",opacity:filtered.findIndex(p=>p.id===selected.id)===filtered.length-1?0.35:1 }}>↓ Next</button>
              </div>
            </div>
            <PlayerDrawer player={selected} onClose={()=>setSelected(null)} onSave={handleSave} onFixInfo={handleFixInfo} allPlayers={players} onRemove={setRemoving} invite={invites[selected.id]}/>
          </div>
        )}

      </div>{/* end split */}

      {/* Committee adjustment modal */}
      {editingAdj&&<CommitteeAdjustmentEditor player={editingAdj} onSave={handleAdjSave} onClose={()=>setEditingAdj(null)}/>}

      {/* #28 undo toast */}
      {undoStack.length>0&&(
        <div style={{ position:"fixed",bottom:70,right:24,display:"flex",alignItems:"center",gap:10,
          background:"#1a1a2e",borderRadius:99,padding:"8px 16px",
          boxShadow:"0 8px 24px rgba(0,0,0,.2)",zIndex:1000,animation:"slideUp .25s ease" }}>
          <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"rgba(212,160,23,.7)" }}>Change made</span>
          <button onClick={handleUndo} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,background:"#D4A017",color:"#1a1a2e",border:"none",padding:"3px 12px",borderRadius:99,cursor:"pointer" }}>↩ Undo (Ctrl+Z)</button>
        </div>
      )}

      {removedUndo&&(
        <div style={{ position:"fixed",bottom:70,right:24,display:"flex",alignItems:"center",gap:10,background:"#1a1a2e",borderRadius:99,padding:"8px 16px",boxShadow:"0 8px 24px rgba(0,0,0,.2)",zIndex:2000 }}>
          <span style={{ fontFamily:"'DM Mono',monospace",fontSize:12,color:"rgba(212,160,23,.85)" }}>{removedUndo.name} removed</span>
          <button onClick={undoRemove} style={{ fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,background:"#D4A017",color:"#1a1a2e",border:"none",padding:"3px 12px",borderRadius:99,cursor:"pointer" }}>↩ Undo</button>
        </div>
      )}

      {/* Toast */}
      {toast&&(
        <div style={{ position:"fixed",bottom:24,left:"50%",transform:"translateX(-50%)",
          fontFamily:"'DM Mono',monospace",fontSize:12,fontWeight:500,
          background:"#1a1a2e",color:"#D4A017",padding:"10px 22px",
          borderRadius:99,boxShadow:"0 8px 24px rgba(0,0,0,.2)",
          zIndex:2000,animation:"slideUp .25s ease",whiteSpace:"nowrap" }}>
          {toast}
        </div>
      )}
    </div>
  );
}

const TH = { fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em",padding:"7px 12px",textAlign:"left",borderBottom:"1px solid #E8E6DF",cursor:"pointer",userSelect:"none",whiteSpace:"nowrap",background:"#FAFAF8",position:"sticky",top:0,zIndex:10 };
const TD = { padding:"7px 12px",verticalAlign:"middle",borderBottom:"1px solid #F3F2ED" };
const fL = { fontFamily:"'DM Mono',monospace",fontSize:11,color:"#5B6270",textTransform:"uppercase",letterSpacing:".07em",display:"block",marginBottom:5 };
const inputS = { fontFamily:"'DM Mono',monospace",fontSize:12,width:"100%",background:"#F6F5F0",border:"1px solid #E8E6DF",borderRadius:6,padding:"7px 10px",color:"#333",outline:"none" };
const pageBtn = { fontFamily:"'DM Mono',monospace",fontSize:12,background:"#fff",border:"1px solid #E8E6DF",color:"#555",padding:"6px 14px",borderRadius:8,cursor:"pointer" };
