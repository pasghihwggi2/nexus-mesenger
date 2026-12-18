"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeft, ArrowUpRight, Bell, Check, Clapperboard, Compass, Film, Flame,
  Heart, Home, LogOut, MessageCircle, MoreHorizontal, Play, Plus, Search,
  Settings, ShieldCheck, ThumbsUp, Upload, UserRound, Video, X
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { User } from "@supabase/supabase-js";

type Profile = { id: string; username: string | null; display_name: string; avatar_url: string | null; bio?: string };
type VideoRow = { id: string; author_id: string; title: string; description: string; storage_path: string; created_at: string; views_count: number };
type CommentRow = { id: string; video_id: string; author_id: string; body: string; created_at: string };
type VideoItem = VideoRow & { author: Profile | null; likes: string[] };
type CommentItem = CommentRow & { author: Profile | null };

const supabase = createClient();
const initials = (name = "?") => name.trim().slice(0, 1).toUpperCase();
const publicUrl = (path: string) => supabase.storage.from("twetty-videos").getPublicUrl(path).data.publicUrl;
const timeAgo = (value: string) => {
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "только что";
  if (seconds < 3600) return Math.floor(seconds / 60) + " мин. назад";
  if (seconds < 86400) return Math.floor(seconds / 3600) + " ч. назад";
  if (seconds < 604800) return Math.floor(seconds / 86400) + " дн. назад";
  return new Date(value).toLocaleDateString("ru-RU");
};

export default function HomePage() {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [viewedProfile, setViewedProfile] = useState<Profile | null>(null);
  const [profileVideos, setProfileVideos] = useState<VideoItem[]>([]);
  const [profileStats, setProfileStats] = useState({ followers: 0, following: 0 });
  const [mode, setMode] = useState<"signup" | "login">("signup");
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [videos, setVideos] = useState<VideoItem[]>([]);
  const [filter, setFilter] = useState<"all" | "mine" | "popular" | "following">("all");
  const [following, setFollowing] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<VideoItem | null>(null);
  const [showUpload, setShowUpload] = useState(false);
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadDescription, setUploadDescription] = useState("");
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);

  const loadProfile = useCallback(async (id: string) => {
    const { data } = await supabase.from("profiles").select("id,username,display_name,avatar_url,bio").eq("id", id).maybeSingle();
    setProfile((data as Profile | null) || null);
  }, []);

  const loadVideos = useCallback(async () => {
    const { data, error } = await supabase.from("videos").select("*").order("created_at", { ascending: false }).limit(100);
    if (error) { setNotice(error.message); return; }
    const rows = (data || []) as VideoRow[];
    const ids = [...new Set(rows.map(v => v.author_id))];
    const videoIds = rows.map(v => v.id);
    const [{ data: profiles }, { data: likes }] = await Promise.all([
      ids.length ? supabase.from("profiles").select("id,username,display_name,avatar_url,bio").in("id", ids) : Promise.resolve({ data: [] as Profile[] }),
      videoIds.length ? supabase.from("video_likes").select("video_id,user_id").in("video_id", videoIds) : Promise.resolve({ data: [] as {video_id:string;user_id:string}[] })
    ]);
    const profileMap = new Map(((profiles || []) as Profile[]).map(p => [p.id, p]));
    const likeMap = new Map<string, string[]>();
    (likes || []).forEach((like: {video_id:string;user_id:string}) => likeMap.set(like.video_id, [...(likeMap.get(like.video_id) || []), like.user_id]));
    setVideos(rows.map(v => ({ ...v, author: profileMap.get(v.author_id) || null, likes: likeMap.get(v.id) || [] })));
  }, []);

  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => {
      if (!alive) return;
      if (data.user) { setUser(data.user); loadProfile(data.user.id); }
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!alive) return;
      const next = session?.user || null;
      setUser(next);
      if (next) loadProfile(next.id);
      else { setProfile(null); setSelected(null); }
    });
    loadVideos();
    return () => { alive = false; subscription.unsubscribe(); };
  }, [loadProfile, loadVideos]);

  useEffect(() => {
    if (!selected) { setComments([]); return; }
    let alive = true;
    (async () => {
      const { data } = await supabase.from("video_comments").select("*").eq("video_id", selected.id).order("created_at", { ascending: false }).limit(100);
      const rows = (data || []) as CommentRow[];
      const ids = [...new Set(rows.map(c => c.author_id))];
      const { data: people } = ids.length ? await supabase.from("profiles").select("id,username,display_name,avatar_url").in("id", ids) : { data: [] as Profile[] };
      const map = new Map(((people || []) as Profile[]).map(p => [p.id, p]));
      if (alive) setComments(rows.map(c => ({ ...c, author: map.get(c.author_id) || null })));
    })();
    return () => { alive = false; };
  }, [selected]);

  const shownVideos = useMemo(() => {
    let list = [...videos];
    if (filter === "mine") list = list.filter(v => v.author_id === user?.id);
    if (filter === "following") list = list.filter(v => following.includes(v.author_id));
    if (filter === "popular") list.sort((a, b) => b.likes.length - a.likes.length);
    const q = search.trim().toLowerCase();
    if (q) list = list.filter(v => v.title.toLowerCase().includes(q) || v.description.toLowerCase().includes(q) || (v.author?.display_name || "").toLowerCase().includes(q) || (v.author?.username || "").toLowerCase().includes(q));
    return list;
  }, [videos, filter, search, user, following]);

  useEffect(() => {
    if (!user) { setFollowing([]); return; }
    supabase.from("video_subscriptions").select("creator_id").eq("subscriber_id", user.id).then(({ data }) => setFollowing((data || []).map((row: {creator_id:string}) => row.creator_id)));
  }, [user]);

  useEffect(() => {
    if (selected && user) supabase.rpc("record_video_view", { p_video_id: selected.id }).then(() => loadVideos());
  }, [selected?.id, user?.id, loadVideos]);

  async function openProfile(id: string) {
    setSelected(null); setViewedProfile(null); setMobileNav(false);
    const [{ data: person }, { data: posts }, { count: followers }, { count: follows }] = await Promise.all([
      supabase.from("profiles").select("id,username,display_name,avatar_url,bio").eq("id", id).maybeSingle(),
      supabase.from("videos").select("*").eq("author_id", id).order("created_at", { ascending: false }),
      supabase.from("video_subscriptions").select("subscriber_id", { count: "exact", head: true }).eq("creator_id", id),
      supabase.from("video_subscriptions").select("creator_id", { count: "exact", head: true }).eq("subscriber_id", id)
    ]);
    if (!person) { setNotice("Профиль не найден."); return; }
    const rows = (posts || []) as VideoRow[];
    const ids = rows.map(v => v.id);
    const { data: likes } = ids.length ? await supabase.from("video_likes").select("video_id,user_id").in("video_id", ids) : { data: [] as {video_id:string;user_id:string}[] };
    const likeMap = new Map<string,string[]>();
    (likes || []).forEach((like: {video_id:string;user_id:string}) => likeMap.set(like.video_id,[...(likeMap.get(like.video_id)||[]),like.user_id]));
    setViewedProfile(person as Profile);
    setProfileVideos(rows.map(v=>({...v,author:person as Profile,likes:likeMap.get(v.id)||[]})));
    setProfileStats({ followers: followers || 0, following: follows || 0 });
    window.scrollTo({top:0,behavior:"smooth"});
  }

  async function toggleSubscription(creatorId: string) {
    if (!user) return;
    const isFollowing = following.includes(creatorId);
    const result = isFollowing
      ? await supabase.from("video_subscriptions").delete().eq("subscriber_id", user.id).eq("creator_id", creatorId)
      : await supabase.from("video_subscriptions").insert({ subscriber_id: user.id, creator_id: creatorId });
    if (result.error) { setNotice(result.error.message); return; }
    setFollowing(prev => isFollowing ? prev.filter(id => id !== creatorId) : [...prev, creatorId]);
    if (viewedProfile?.id === creatorId) setProfileStats(s => ({ ...s, followers: Math.max(0, s.followers + (isFollowing ? -1 : 1)) }));
  }

  async function submitAuth(e: FormEvent) {
    e.preventDefault(); setBusy(true); setNotice("");
    const name = username.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,24}$/.test(name)) { setBusy(false); setNotice("Ник: 3–24 символа, латинские буквы, цифры или _."); return; }
    const email = name + "@nexus.invalid";
    const result = mode === "signup"
      ? await supabase.auth.signUp({ email, password, options: { data: { username: name, display_name: displayName.trim() || name } } })
      : await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else if (mode === "signup" && !result.data.session) setNotice("Подтверждение регистрации включено в Supabase. Его нужно отключить в настройках Auth.");
  }

  async function uploadVideo(e: FormEvent) {
    e.preventDefault();
    if (!user || !uploadFile || !uploadTitle.trim()) return;
    if (!uploadFile.type.startsWith("video/")) { setNotice("Выбери видеофайл."); return; }
    if (uploadFile.size > 50 * 1024 * 1024) { setNotice("Максимальный размер видео — 50 МБ."); return; }
    setUploading(true); setNotice("");
    const safeName = uploadFile.name.replace(/[^\w.\-]/g, "_");
    const path = user.id + "/" + crypto.randomUUID() + "-" + safeName;
    const { error: storageError } = await supabase.storage.from("twetty-videos").upload(path, uploadFile, { contentType: uploadFile.type, upsert: false });
    if (storageError) { setUploading(false); setNotice(storageError.message); return; }
    const { error: rowError } = await supabase.from("videos").insert({ author_id: user.id, title: uploadTitle.trim(), description: uploadDescription.trim(), storage_path: path });
    if (rowError) {
      await supabase.storage.from("twetty-videos").remove([path]);
      setUploading(false); setNotice(rowError.message); return;
    }
    setUploading(false); setShowUpload(false); setUploadTitle(""); setUploadDescription(""); setUploadFile(null); setFilter("all");
    await loadVideos();
  }

  async function toggleLike(video: VideoItem) {
    if (!user) { setNotice("Войди в аккаунт, чтобы поставить лайк."); return; }
    const liked = video.likes.includes(user.id);
    const result = liked
      ? await supabase.from("video_likes").delete().eq("video_id", video.id).eq("user_id", user.id)
      : await supabase.from("video_likes").insert({ video_id: video.id, user_id: user.id });
    if (result.error) { setNotice(result.error.message); return; }
    const nextLikes = liked ? video.likes.filter(id => id !== user.id) : [...video.likes, user.id];
    setVideos(prev => prev.map(v => v.id === video.id ? { ...v, likes: nextLikes } : v));
    setSelected(prev => prev?.id === video.id ? { ...prev, likes: nextLikes } : prev);
  }

  async function postComment(e: FormEvent) {
    e.preventDefault();
    if (!user || !selected || !commentDraft.trim() || commentBusy) return;
    setCommentBusy(true);
    const { data, error } = await supabase.from("video_comments").insert({ video_id: selected.id, author_id: user.id, body: commentDraft.trim() }).select("*").single();
    setCommentBusy(false);
    if (error) { setNotice(error.message); return; }
    const { data: author } = await supabase.from("profiles").select("id,username,display_name,avatar_url").eq("id", user.id).maybeSingle();
    setComments(prev => [{ ...(data as CommentRow), author: (author as Profile) || profile }, ...prev]);
    setCommentDraft("");
  }

  async function deleteVideo(video: VideoItem) {
    if (!user || video.author_id !== user.id || !confirm("Удалить это видео?")) return;
    const { error } = await supabase.from("videos").delete().eq("id", video.id);
    if (error) { setNotice(error.message); return; }
    await supabase.storage.from("twetty-videos").remove([video.storage_path]);
    setVideos(prev => prev.filter(v => v.id !== video.id));
    if (selected?.id === video.id) setSelected(null);
  }

  async function signOut() { await supabase.auth.signOut(); setSelected(null); }

  if (!user) return (
    <main className="auth-page">
      <div className="auth-top"><a className="tw-brand" href="#"><span className="tw-logo"><Play size={18} fill="currentColor"/></span>Twetty</a><span className="auth-top-note">VIDEO COMMUNITY</span></div>
      <section className="auth-layout">
        <div className="auth-intro"><div className="auth-eyebrow"><span/> ТВОЯ ВИДЕОПЛАТФОРМА</div><h1>Смотри.<br/><em>Создавай.</em><br/>Делись.</h1><p>Открывай новые видео, загружай собственные ролики и находи авторов, на которых хочется подписаться.</p><div className="auth-points"><span><Play size={15}/> Видео без границ</span><span><Upload size={15}/> Твои публикации</span><span><Heart size={15}/> Реакции и комментарии</span></div></div>
        <div className="auth-card"><div className="auth-card-top"><span className="auth-pill">TWETTY ACCOUNT</span><span className="auth-lock"><ShieldCheck size={16}/></span></div><h2>{mode === "signup" ? "Создай аккаунт" : "С возвращением"}</h2><p>Войди, чтобы смотреть и публиковать видео.</p><div className="auth-tabs"><button className={mode === "signup" ? "active" : ""} onClick={() => {setMode("signup");setNotice("");}}>Регистрация</button><button className={mode === "login" ? "active" : ""} onClick={() => {setMode("login");setNotice("");}}>Войти</button></div><form onSubmit={submitAuth}>{mode === "signup" && <><label>Имя</label><input value={displayName} onChange={e=>setDisplayName(e.target.value)} placeholder="Как тебя называть" maxLength={40}/></>}<label>Ник</label><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="например, alex_123" autoComplete="username" required minLength={3} maxLength={24}/><label>Пароль</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Минимум 8 символов" autoComplete={mode === "signup" ? "new-password" : "current-password"} minLength={8} required/><button className="primary-btn auth-submit" disabled={busy}>{busy ? "Подожди..." : mode === "signup" ? "Создать аккаунт" : "Войти"} <ArrowUpRight size={17}/></button></form>{notice && <div className="auth-notice">{notice}</div>}<div className="auth-foot"><ShieldCheck size={14}/> Твой аккаунт защищён</div></div>
      </section><footer className="auth-footer"><span>© 2026 TWETTY</span><span>WATCH WHAT YOU LOVE.</span><span>MADE FOR CREATORS <span className="footer-dot">●</span></span></footer>
    </main>
  );

  return (
    <main className="tw-app">
      <header className="app-header"><button className="mobile-menu" onClick={()=>setMobileNav(v=>!v)}><MoreHorizontal size={22}/></button><a className="tw-brand" href="#" onClick={e=>{e.preventDefault();setSelected(null);setViewedProfile(null);setFilter("all");}}><span className="tw-logo"><Play size={17} fill="currentColor"/></span>Twetty</a><div className="global-search"><Search size={17}/><input value={search} onChange={e=>{setSearch(e.target.value);setSelected(null);}} placeholder="Найти видео или автора..."/><kbd>⌘ K</kbd></div><div className="header-right"><button className="upload-top" onClick={()=>setShowUpload(true)}><Plus size={17}/> <span>Загрузить</span></button><button className="header-icon" title="Уведомления"><Bell size={19}/></button><button className="user-avatar" title="Мой профиль" onClick={()=>openProfile(user.id)}>{initials(profile?.display_name || username)}</button></div></header>
      <div className="app-body">
        <aside className={"app-sidebar "+(mobileNav?"mobile-open":"")}><div className="side-group"><div className="side-caption">МЕНЮ</div><button className={!selected && filter==="all"?"side-link active":"side-link"} onClick={()=>{setSelected(null);setFilter("all");setMobileNav(false);}}><Home size={18}/> Главная</button><button className={!selected && filter==="popular"?"side-link active":"side-link"} onClick={()=>{setSelected(null);setFilter("popular");setMobileNav(false);}}><Flame size={18}/> Популярное</button><button className={!selected && filter==="mine"?"side-link active":"side-link"} onClick={()=>{setSelected(null);setFilter("mine");setMobileNav(false);}}><UserRound size={18}/> Мои видео</button></div><div className="side-divider"/><div className="side-group"><div className="side-caption">ТВОЙ TWETTY</div><button className="side-link" onClick={()=>setShowUpload(true)}><Upload size={18}/> Загрузить видео</button><button className={filter==="following"?"side-link active":"side-link"} onClick={()=>{setSelected(null);setFilter("following");setMobileNav(false);}}><Compass size={18}/> Подписки <span className="soon-tag">{following.length}</span></button></div><div className="sidebar-bottom"><div className="creator-card"><div className="creator-icon"><Video size={18}/></div><b>Есть что показать?</b><p>Поделись своим первым видео с сообществом.</p><button onClick={()=>setShowUpload(true)}>Загрузить <ArrowUpRight size={14}/></button></div><div className="sidebar-user"><span className="user-avatar small">{initials(profile?.display_name || username)}</span><div><b>{profile?.display_name || "Пользователь"}</b><small>@{profile?.username || "twetty"}</small></div><button onClick={signOut} title="Выйти"><LogOut size={17}/></button></div></div></aside>
        <section className="content-area">
          {viewedProfile ? <div className="profile-page"><button className="back-home" onClick={()=>setViewedProfile(null)}><ArrowLeft size={16}/> Назад</button><section className="profile-hero"><div className="profile-avatar-large">{initials(viewedProfile.display_name || viewedProfile.username || "T")}</div><div className="profile-identity"><span className="feed-kicker">TWETTY CREATOR</span><h1>{viewedProfile.display_name || viewedProfile.username}</h1><p>@{viewedProfile.username || "user"}</p>{viewedProfile.bio && <div className="profile-bio">{viewedProfile.bio}</div>}<div className="profile-stats"><span><b>{profileVideos.length}</b> видео</span><span><b>{profileStats.followers}</b> подписчиков</span><span><b>{profileStats.following}</b> подписок</span></div></div>{viewedProfile.id !== user.id && <button className={following.includes(viewedProfile.id)?"profile-follow-btn following":"profile-follow-btn"} onClick={()=>toggleSubscription(viewedProfile.id)}>{following.includes(viewedProfile.id)?"Вы подписаны":"Подписаться"}</button>}</section><div className="feed-heading"><div><span className="feed-kicker">КАНАЛ АВТОРА</span><h2>Видео автора</h2></div></div>{profileVideos.length ? <div className="video-grid">{profileVideos.map(v=><article className="video-card" key={v.id}><button className="video-thumb" onClick={()=>{setViewedProfile(null);setSelected(v);setComments([]);}}><video src={publicUrl(v.storage_path)+"#t=0.1"} preload="metadata" muted playsInline/><span className="thumb-play"><Play size={19} fill="currentColor"/></span><span className="thumb-duration">▶ СМОТРЕТЬ</span></button><div className="video-card-info"><span className="user-avatar small">{initials(viewedProfile.display_name || "T")}</span><div className="video-card-text"><button className="video-card-title" onClick={()=>{setViewedProfile(null);setSelected(v);}}>{v.title}</button><span>{v.views_count || 0} просмотров</span><small>{v.likes.length} лайков · {timeAgo(v.created_at)}</small></div></div></article>)}</div> : <div className="empty-feed"><h3>Пока нет видео</h3><p>Когда автор опубликует видео, оно появится здесь.</p></div>}</div> : selected ? <div className="watch-page"><button className="back-home" onClick={()=>setSelected(null)}><ArrowLeft size={16}/> Назад к видео</button><div className="watch-layout"><div className="watch-main"><div className="player-wrap"><video key={selected.id} src={publicUrl(selected.storage_path)} controls playsInline autoPlay className="main-player">Твой браузер не поддерживает видео.</video></div><h1 className="watch-title">{selected.title}</h1><div className="watch-meta-row"><div className="author-line"><button className="user-avatar profile-avatar-button" onClick={()=>openProfile(selected.author_id)}>{initials(selected.author?.display_name || "T")}</button><div><button className="author-name-button" onClick={()=>openProfile(selected.author_id)}>{selected.author?.display_name || "Автор"}</button><small>@{selected.author?.username || "twetty"} · {timeAgo(selected.created_at)}</small></div></div><div className="watch-actions">{selected.author_id!==user.id && <button className={following.includes(selected.author_id)?"liked":""} onClick={()=>toggleSubscription(selected.author_id)}>{following.includes(selected.author_id)?"Вы подписаны":"Подписаться"}</button>}<button className={selected.likes.includes(user.id)?"liked":""} onClick={()=>toggleLike(selected)}><ThumbsUp size={17}/> {selected.likes.length}</button>{selected.author_id===user.id && <button className="delete-action" onClick={()=>deleteVideo(selected)}><X size={17}/> Удалить</button>}</div></div>{selected.description && <div className="video-description">{selected.description}</div>}<div className="comments-section"><h3>Комментарии <span>{comments.length}</span></h3>{user && <form className="comment-form" onSubmit={postComment}><span className="user-avatar small">{initials(profile?.display_name || "T")}</span><input value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Оставь комментарий..." maxLength={2000}/><button disabled={!commentDraft.trim()||commentBusy}><ArrowUpRight size={17}/></button></form>}{comments.map(c=><div className="comment-row" key={c.id}><span className="user-avatar small">{initials(c.author?.display_name || "?")}</span><div><b>{c.author?.display_name || "Пользователь"} <small>@{c.author?.username || "user"} · {timeAgo(c.created_at)}</small></b><p>{c.body}</p></div></div>)}{!comments.length && <div className="no-comments">Пока нет комментариев. Будь первым!</div>}</div></div><aside className="watch-side"><div className="side-caption">ЕЩЁ ВИДЕО</div>{videos.filter(v=>v.id!==selected.id).slice(0,7).map(v=><button className="related-video" key={v.id} onClick={()=>{setSelected(v);window.scrollTo({top:0,behavior:"smooth"});}}><span className="related-thumb"><Play size={18} fill="currentColor"/></span><span><b>{v.title}</b><small>{v.author?.display_name || "Автор"} · {v.likes.length} лайков</small></span></button>)}</aside></div></div> :
          <><div className="welcome-banner"><div className="banner-copy"><span className="banner-kicker"><Clapperboard size={14}/> TWETTY COMMUNITY</span><h1>Твоя лента.<br/><em>Твои открытия.</em></h1><p>Смотри интересное. Публикуй своё. Находи вдохновение.</p><button onClick={()=>setShowUpload(true)}>Опубликовать видео <ArrowUpRight size={16}/></button></div><div className="banner-art"><div className="art-orbit orbit-one"/><div className="art-orbit orbit-two"/><div className="art-play"><Play size={46} fill="currentColor"/></div><span className="art-spark spark-one">✦</span><span className="art-spark spark-two">✳</span></div></div><div className="feed-heading"><div><span className="feed-kicker">СМОТРИ И ОТКРЫВАЙ</span><h2>{filter==="mine"?"Мои видео":filter==="popular"?"Популярное":filter==="following"?"Видео подписок":"Свежие видео"}</h2></div><div className="feed-filters"><button className={filter==="all"?"active":""} onClick={()=>setFilter("all")}>Все</button><button className={filter==="popular"?"active":""} onClick={()=>setFilter("popular")}>Популярное</button><button className={filter==="mine"?"active":""} onClick={()=>setFilter("mine")}>Мои</button></div></div>{shownVideos.length ? <div className="video-grid">{shownVideos.map(v=><article className="video-card" key={v.id}><button className="video-thumb" onClick={()=>{setSelected(v);setComments([]);window.scrollTo({top:0,behavior:"smooth"});}}><video src={publicUrl(v.storage_path)+"#t=0.1"} preload="metadata" muted playsInline/><span className="thumb-play"><Play size={19} fill="currentColor"/></span><span className="thumb-duration">▶ СМОТРЕТЬ</span></button><div className="video-card-info"><button className="user-avatar small profile-avatar-button" onClick={()=>openProfile(v.author_id)}>{initials(v.author?.display_name || "T")}</button><div className="video-card-text"><button className="video-card-title" onClick={()=>setSelected(v)}>{v.title}</button><button className="video-author-link" onClick={()=>openProfile(v.author_id)}>{v.author?.display_name || "Автор"} · @{v.author?.username || "twetty"}</button><small>{v.views_count || 0} просмотров · {v.likes.length} лайков · {timeAgo(v.created_at)}</small></div><button className="card-more" onClick={()=>v.author_id===user.id?deleteVideo(v):setNotice("Видео опубликовано в Twetty.")}><MoreHorizontal size={18}/></button></div></article>)}</div> : <div className="empty-feed"><div className="empty-visual"><Film size={34}/></div><h3>{search?"Ничего не найдено":filter==="mine"?"Ты ещё не загрузил видео":"Здесь пока тихо"}</h3><p>{search?"Попробуй изменить запрос.":"Стань первым автором Twetty — загрузи своё первое видео!"}</p>{!search && <button className="primary-btn" onClick={()=>setShowUpload(true)}><Upload size={16}/> Загрузить видео</button>}</div>}</>}
        </section>
      </div>
      {showUpload && <div className="modal-backdrop" onClick={()=>!uploading&&setShowUpload(false)}><div className="upload-modal" onClick={e=>e.stopPropagation()}><div className="modal-heading"><div><span className="feed-kicker">НОВАЯ ПУБЛИКАЦИЯ</span><h2>Загрузи видео</h2></div><button onClick={()=>setShowUpload(false)} disabled={uploading}><X size={20}/></button></div><form onSubmit={uploadVideo}><label className="file-drop"><input type="file" accept="video/mp4,video/webm,video/quicktime,video/x-m4v" onChange={e=>setUploadFile(e.target.files?.[0] || null)} hidden/><span className="drop-icon"><Upload size={23}/></span><b>{uploadFile ? uploadFile.name : "Выбери видеофайл"}</b><small>{uploadFile ? (uploadFile.size/1024/1024).toFixed(1)+" МБ" : "MP4, WebM или MOV · до 50 МБ"}</small><span className="choose-file">Выбрать файл</span></label><label>Название видео</label><input className="modal-input" value={uploadTitle} onChange={e=>setUploadTitle(e.target.value)} placeholder="О чём твоё видео?" maxLength={120} required/><label>Описание <span>необязательно</span></label><textarea className="modal-input" value={uploadDescription} onChange={e=>setUploadDescription(e.target.value)} placeholder="Расскажи немного о видео..." maxLength={5000} rows={4}/><button className="primary-btn publish-btn" disabled={uploading||!uploadFile||!uploadTitle.trim()}>{uploading?"Загружаю видео...":"Опубликовать"} <ArrowUpRight size={17}/></button><p className="upload-hint"><ShieldCheck size={13}/> Загружая видео, ты подтверждаешь, что имеешь право его публиковать.</p></form></div></div>}
      {notice && <button className="toast" onClick={()=>setNotice("")}>{notice}<X size={14}/></button>}
    </main>
  );
}
