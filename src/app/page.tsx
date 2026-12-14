"use client";

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Check, CheckCheck, LogOut, MessageCircle,
  MoreHorizontal, Paperclip, Plus, Search, Send, ShieldCheck,
  Smile, Users, X, Zap
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";

type Profile = { id: string; username: string | null; display_name: string; avatar_url: string | null; bio?: string };
type Conversation = { id: string; kind: "direct" | "group"; title: string | null; updated_at: string; conversation_members: { user_id: string; profiles: Profile[] | Profile | null }[] };
type Message = { id: string; conversation_id: string; sender_id: string; body: string; attachment_path: string | null; attachment_name: string | null; created_at: string };

const supabase = createClient();
const initials = (name = "?") => name.trim().slice(0, 1).toUpperCase();
const timeLabel = (value: string) => new Date(value).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" });

export default function Home() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeId, setActiveId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [search, setSearch] = useState("");
  const [people, setPeople] = useState<Profile[]>([]);
  const [showPeople, setShowPeople] = useState(false);
  const [showGroup, setShowGroup] = useState(false);
  const [groupName, setGroupName] = useState("");
  const [groupUsers, setGroupUsers] = useState<Profile[]>([]);
  const [sending, setSending] = useState(false);
  const [mobileChat, setMobileChat] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const active = conversations.find(c => c.id === activeId) || null;
  const activePeople = active?.conversation_members?.flatMap(m => Array.isArray(m.profiles) ? m.profiles : m.profiles ? [m.profiles] : []) || [];
  const activeTitle = active?.kind === "group" ? (active.title || "Группа") : (activePeople.find(p => p.id !== user?.id)?.display_name || "Личный чат");
  const filteredConversations = useMemo(() => conversations, [conversations]);

  const loadProfile = useCallback(async (id: string) => {
    const { data } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    if (data) setProfile(data as Profile);
  }, []);

  const loadConversations = useCallback(async (id: string) => {
    const { data, error } = await supabase.from("conversation_members")
      .select("conversation_id, conversations(id,kind,title,updated_at,conversation_members(user_id,profiles(id,username,display_name,avatar_url)))")
      .eq("user_id", id).order("joined_at", { ascending: false });
    if (error) { setNotice(error.message); return; }
    const list = (data || []).flatMap(row => { const related = row.conversations; return Array.isArray(related) ? related.flat(2) : related ? [related] : []; }) as unknown as Conversation[];
    const unique = Array.from(new Map(list.map(c => [c.id, c])).values());
    setConversations(unique);
    setActiveId(current => current || unique[0]?.id || "");
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      if (data.user) {
        setUser(data.user);
        loadProfile(data.user.id);
        loadConversations(data.user.id);
      }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      const next = session?.user || null;
      setUser(next);
      if (next) {
        loadProfile(next.id);
        loadConversations(next.id);
      } else {
        setProfile(null); setConversations([]); setMessages([]); setActiveId("");
      }
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [loadConversations, loadProfile]);

  useEffect(() => {
    if (!activeId || !user) { setMessages([]); return; }
    let alive = true;
    const load = async () => {
      const { data, error } = await supabase.from("messages").select("*")
        .eq("conversation_id", activeId).order("created_at", { ascending: true }).limit(300);
      if (alive && !error) setMessages((data || []) as Message[]);
      if (error) setNotice(error.message);
    };
    load();
    const channel = supabase.channel("messages:" + activeId)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: "conversation_id=eq." + activeId }, payload => {
        if (payload.eventType === "INSERT") setMessages(prev => prev.some(m => m.id === (payload.new as Message).id) ? prev : [...prev, payload.new as Message]);
        if (payload.eventType === "UPDATE") setMessages(prev => prev.map(m => m.id === (payload.new as Message).id ? payload.new as Message : m));
      }).subscribe();
    return () => { alive = false; supabase.removeChannel(channel); };
  }, [activeId, user]);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  async function submitAuth(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice("");
    const normalizedUsername = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(normalizedUsername)) {
      setBusy(false);
      setNotice("Ник должен содержать 3–24 символа: латинские буквы, цифры или _.");
      return;
    }
    const authEmail = normalizedUsername + "@nexus.invalid";
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email: authEmail, password, options: { data: { username: normalizedUsername, display_name: displayName.trim() || normalizedUsername } } })
      : await supabase.auth.signInWithPassword({ email: authEmail, password });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else if (mode === "signup" && !result.data.session) setNotice("Регистрация создана, но подтверждение email всё ещё включено в Supabase. Его нужно отключить в настройках Auth.");
    else setNotice("");
  }

  async function searchPeople(value: string) {
    setSearch(value);
    if (!value.trim() || !user) { setPeople([]); return; }
    const q = value.trim().replace(/^@/, "").replace(/[,%()]/g, "");
    const { data } = await supabase.from("profiles").select("id,username,display_name,avatar_url,bio")
      .neq("id", user.id).or("display_name.ilike.%"+q+"%,username.ilike.%"+q+"%").limit(12);
    setPeople((data || []) as Profile[]);
  }

  async function createConversation(kind: "direct" | "group", title: string, members: Profile[]) {
    if (!user) return;
    if (kind === "direct" && members[0]) {
      const existing = conversations.find(c => c.kind === "direct" && c.conversation_members?.some(m => m.user_id === members[0].id));
      if (existing) {
        setActiveId(existing.id); setMobileChat(true); setShowPeople(false); setSearch(""); setPeople([]);
        return;
      }
    }
    const { data: conversation, error } = await supabase.from("conversations")
      .insert({ kind, title: kind === "group" ? title.trim() : null, created_by: user.id }).select().single();
    if (error || !conversation) { setNotice(error?.message || "Не удалось создать чат"); return; }
    const { error: ownerError } = await supabase.from("conversation_members").insert({ conversation_id: conversation.id, user_id: user.id, role: "owner" });
    if (ownerError) { setNotice(ownerError.message); return; }
    if (members.length) {
      const { error: memberError } = await supabase.from("conversation_members").insert(members.map(p => ({ conversation_id: conversation.id, user_id: p.id, role: "member" })));
      if (memberError) { setNotice(memberError.message); return; }
    }
    setShowPeople(false); setShowGroup(false); setSearch(""); setPeople([]); setGroupUsers([]); setGroupName("");
    await loadConversations(user.id);
    setActiveId(conversation.id); setMobileChat(true);
  }

  async function sendMessage(e?: FormEvent) {
    e?.preventDefault();
    if (!draft.trim() || !activeId || !user || sending) return;
    const body = draft.trim(); setDraft(""); setSending(true);
    const { error } = await supabase.from("messages").insert({ conversation_id: activeId, sender_id: user.id, body });
    setSending(false);
    if (error) { setDraft(body); setNotice(error.message); }
  }

  async function uploadFile(file?: File) {
    if (!file || !activeId || !user) return;
    if (file.size > 20 * 1024 * 1024) { setNotice("Файл больше 20 МБ"); return; }
    const safeName = file.name.replace(/[^\w.\-]/g, "_");
    const path = activeId + "/" + user.id + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: uploadError } = await supabase.storage.from("chat-files").upload(path, file);
    if (uploadError) { setNotice(uploadError.message); return; }
    const { error } = await supabase.from("messages").insert({ conversation_id: activeId, sender_id: user.id, body: "", attachment_path: path, attachment_name: file.name });
    if (error) setNotice(error.message);
  }

  async function signOut() { await supabase.auth.signOut(); }

  if (!user) return (
    <main className="shell">
      <nav className="topbar"><a className="brand" href="#"><span className="brand-mark"><MessageCircle size={19}/></span>NEXUS</a><span className="top-note"><span className="pulse"/> PRIVATE MESSAGING</span><a className="github-link" href="https://github.com/pasghihwggi2/nexus-mesenger" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={15}/></a></nav>
      <section className="hero">
        <div className="hero-copy"><div className="eyebrow"><span/> A BETTER WAY TO CONNECT</div><h1>Your people.<br/><em>Your space.</em></h1><p className="lead">Место, где разговоры становятся ближе. Быстрые личные сообщения, групповые чаты и никакого лишнего шума.</p><div className="feature-list"><div><span className="feature-icon"><Zap size={17}/></span><span><b>Мгновенно</b><small>Сообщения в реальном времени</small></span></div><div><span className="feature-icon"><ShieldCheck size={17}/></span><span><b>Приватно</b><small>Доступ к чатам только у участников</small></span></div><div><span className="feature-icon"><Users size={17}/></span><span><b>Вместе</b><small>Личные и групповые беседы</small></span></div></div></div>
        <div className="auth-wrap"><div className="auth-glow"/><div className="auth-card"><div className="card-kicker">WELCOME TO NEXUS</div><h2>{mode === "signup" ? "Создай свой аккаунт" : "С возвращением"}</h2><p className="muted">Твоё общение начинается здесь.</p><div className="tabs"><button className={mode === "signup" ? "active" : ""} onClick={() => {setMode("signup");setNotice("");}}>Регистрация</button><button className={mode === "login" ? "active" : ""} onClick={() => {setMode("login");setNotice("");}}>Войти</button></div><form onSubmit={submitAuth}>{mode === "signup" && <><label>Как тебя называть</label><input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Твоё имя" maxLength={40}/></>}<label>Ник</label><input type="text" placeholder="например, alex_123" value={username} onChange={e=>setUsername(e.target.value)} minLength={3} maxLength={24} autoComplete="username" required/><label>Пароль</label><input type="password" placeholder="Минимум 8 символов" value={password} onChange={e=>setPassword(e.target.value)} minLength={8} required/><button className="submit" disabled={busy}>{busy ? "Подожди..." : mode === "signup" ? "Создать аккаунт" : "Войти"} <ArrowUpRight size={17}/></button></form>{notice && <p className="notice">{notice}</p>}<div className="secure"><ShieldCheck size={13}/> Защищённое соединение</div></div></div>
      </section><footer><span>© 2026 NEXUS</span><span>MADE FOR REAL CONNECTIONS</span><span>BUILT WITH CARE <span className="heart">✳</span></span></footer>
    </main>
  );

  return (
    <main className="messenger">
      <aside className={"sidebar " + (mobileChat ? "sidebar-hidden" : "")}>
        <div className="side-head"><a className="brand" href="#"><span className="brand-mark"><MessageCircle size={18}/></span>NEXUS</a><button className="icon-btn" title="Создать чат" onClick={()=>setShowPeople(true)}><Plus size={19}/></button></div>
        <div className="side-search"><Search size={16}/><input placeholder="Найти собеседника..." value={search} onFocus={()=>setShowPeople(true)} onChange={e=>{searchPeople(e.target.value);setShowPeople(true);}}/><button className="search-add" onClick={()=>setShowPeople(true)}><Plus size={16}/></button></div>
        {showPeople && <div className="people-panel"><div className="panel-title"><span>Найти человека по нику</span><button onClick={()=>{setShowPeople(false);setSearch("");setPeople([]);}}><X size={15}/></button></div><button className="group-create" onClick={()=>setShowGroup(true)}><Users size={16}/> Создать группу</button>{!search.trim() && <p className="empty-search">Введи ник человека, например @alex, чтобы начать личный чат.</p>}{people.map(p=><button className="person-row" key={p.id} onClick={()=>createConversation("direct","",[p])}><span className="avatar">{initials(p.display_name)}</span><span><b>{p.display_name}</b><small>{p.username ? "@"+p.username : "Пользователь NEXUS"}</small></span><span className="person-action">Написать <ArrowUpRight size={15}/></span></button>)}{search.trim() && !people.length && <p className="empty-search">Никого не нашли. Попробуй другое имя.</p>}</div>}
        <div className="section-label">СООБЩЕНИЯ <span>{filteredConversations.length}</span></div>
        <div className="conversation-list">{filteredConversations.map(c=>{const others=c.conversation_members?.flatMap(m=>Array.isArray(m.profiles)?m.profiles:m.profiles?[m.profiles]:[]).filter((p):p is Profile=>!!p && p.id!==user.id) || [];const title=c.kind==="group"?c.title:others[0]?.display_name||"Личный чат";return <button key={c.id} className={"conversation-row "+(activeId===c.id?"selected":"")} onClick={()=>{setActiveId(c.id);setMobileChat(true);}}><span className="avatar">{c.kind==="group"?<Users size={17}/>:initials(title||"?")}</span><span className="conversation-meta"><b>{title}</b><small>{c.kind==="group"?"Групповой чат":others[0]?.username?"@"+others[0].username:"Личная беседа"}</small></span><span className="row-time">{timeLabel(c.updated_at)}</span></button>;})}{!filteredConversations.length && <div className="empty-list"><MessageCircle size={24}/><b>Пока тихо</b><span>Найди человека и начни разговор.</span><button onClick={()=>setShowPeople(true)}>Новый диалог</button></div>}</div>
        <div className="profile-bar"><div className="avatar self">{initials(profile?.display_name || user.email)}</div><div className="profile-meta"><b>{profile?.display_name || user.email}</b><small>В сети</small></div><button className="icon-btn" title="Выйти" onClick={signOut}><LogOut size={17}/></button></div>
      </aside>

      <section className={"chat-area "+(!mobileChat?"chat-empty-mobile":"")}>
        {active ? <><header className="chat-header"><button className="back-btn" onClick={()=>setMobileChat(false)}><ArrowLeft size={19}/></button><span className="avatar">{active.kind==="group"?<Users size={17}/>:initials(activeTitle)}</span><div className="chat-heading"><b>{activeTitle}</b><small>{active.kind==="group"?activePeople.length+" участника": "Личная переписка"}</small></div><div className="header-actions"><span className="secure-chip"><span className="pulse"/> PRIVATE</span><button className="icon-btn"><MoreHorizontal size={19}/></button></div></header>
          <div className="messages-area">{messages.length===0?<div className="chat-welcome"><div className="welcome-icon"><MessageCircle size={27}/></div><h2>Начните разговор</h2><p>Первое сообщение — за тобой.</p></div>:messages.map(m=><div key={m.id} className={"message-line "+(m.sender_id===user.id?"mine":"")}><div className="message-bubble">{m.body && <p>{m.body}</p>}{m.attachment_path && <Attachment path={m.attachment_path} name={m.attachment_name || "Файл"}/>}<div className="message-time">{timeLabel(m.created_at)} {m.sender_id===user.id && <CheckCheck size={13}/>}</div></div></div>)}<div ref={bottomRef}/></div>
          <form className="composer" onSubmit={sendMessage}><button type="button" className="icon-btn attach-btn" title="Прикрепить файл" onClick={()=>fileRef.current?.click()}><Paperclip size={19}/></button><input ref={fileRef} type="file" hidden accept="image/*,.pdf,.txt" onChange={e=>{uploadFile(e.target.files?.[0]);e.currentTarget.value="";}}/><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Напиши сообщение..." maxLength={10000}/><button type="button" className="icon-btn emoji-btn" title="Вставить смайлик" onClick={()=>setDraft(v=>v+" 🙂")}><Smile size={19}/></button><button className="send-btn" disabled={!draft.trim()||sending}><Send size={17}/></button></form>
        </>:<div className="no-chat"><div className="welcome-icon"><MessageCircle size={29}/></div><h2>Твоё пространство общения</h2><p>Выбери диалог слева или найди нового собеседника.</p><button className="submit compact" onClick={()=>setShowPeople(true)}><Plus size={16}/> Новый диалог</button></div>}
      </section>
      {showGroup && <div className="modal-backdrop" onClick={()=>setShowGroup(false)}><div className="modal-card" onClick={e=>e.stopPropagation()}><div className="modal-head"><h3>Новая группа</h3><button onClick={()=>setShowGroup(false)}><X size={18}/></button></div><label>Название группы</label><input value={groupName} onChange={e=>setGroupName(e.target.value)} placeholder="Например, Друзья" maxLength={80}/><label>Добавить участников</label><div className="group-picker">{people.map(p=><button key={p.id} className={groupUsers.some(x=>x.id===p.id)?"picked":""} onClick={()=>setGroupUsers(prev=>prev.some(x=>x.id===p.id)?prev.filter(x=>x.id!==p.id):[...prev,p])}><span className="avatar">{initials(p.display_name)}</span>{p.display_name}<Check size={15}/></button>)}</div><p className="hint">Для поиска людей введи имя в строке поиска слева.</p><button className="submit" disabled={!groupName.trim()||!groupUsers.length} onClick={()=>createConversation("group",groupName,groupUsers)}>Создать группу <ArrowUpRight size={16}/></button></div></div>}
      {notice && <button className="toast" onClick={()=>setNotice("")}>{notice}<X size={14}/></button>}
    </main>
  );
}

function Attachment({ path, name }: { path: string; name: string }) {
  const [url, setUrl] = useState("");
  useEffect(() => { let live=true; supabase.storage.from("chat-files").createSignedUrl(path, 3600).then(({data})=>{if(live&&data?.signedUrl)setUrl(data.signedUrl);}); return ()=>{live=false;}; }, [path]);
  if (!url) return <span className="attachment-link"><Paperclip size={14}/> {name}</span>;
  if (/\.(png|jpe?g|gif|webp)$/i.test(name)) return <a href={url} target="_blank" rel="noreferrer"><img className="attachment-image" src={url} alt={name}/></a>;
  return <a className="attachment-link" href={url} target="_blank" rel="noreferrer"><Paperclip size={14}/> {name}</a>;
}
