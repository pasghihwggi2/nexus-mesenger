"use client";

import { useState } from "react";
import { ArrowUpRight, MessageCircle, ShieldCheck, Zap, Users, LockKeyhole } from "lucide-react";

export default function Home() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("signup");
  const [notice, setNotice] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setNotice("Подключаем авторизацию — добавим адрес и ключ Supabase после создания проекта.");
  }

  return (
    <main className="shell">
      <nav className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><MessageCircle size={19} /></span>NEXUS</a>
        <span className="top-note"><span className="pulse" /> PRIVATE MESSAGING</span>
        <a className="github-link" href="https://github.com/pasghihwggi2/nexus-mesenger" target="_blank" rel="noreferrer">GitHub <ArrowUpRight size={15}/></a>
      </nav>
      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><span /> A BETTER WAY TO CONNECT</div>
          <h1>Your people.<br/><em>Your space.</em></h1>
          <p className="lead">Место, где разговоры становятся ближе. Быстрые личные сообщения, групповые чаты и никакого лишнего шума.</p>
          <div className="feature-list">
            <div><span className="feature-icon"><Zap size={17}/></span><span><b>Мгновенно</b><small>Сообщения в реальном времени</small></span></div>
            <div><span className="feature-icon"><ShieldCheck size={17}/></span><span><b>Приватно</b><small>Доступ к чатам только у участников</small></span></div>
            <div><span className="feature-icon"><Users size={17}/></span><span><b>Вместе</b><small>Личные и групповые беседы</small></span></div>
          </div>
        </div>
        <div className="auth-wrap">
          <div className="auth-glow" />
          <div className="auth-card">
            <div className="card-kicker">WELCOME TO NEXUS</div>
            <h2>{mode === "signup" ? "Создай свой аккаунт" : "С возвращением"}</h2>
            <p className="muted">Твоё общение начинается здесь.</p>
            <div className="tabs">
              <button className={mode === "signup" ? "active" : ""} onClick={() => setMode("signup")}>Регистрация</button>
              <button className={mode === "login" ? "active" : ""} onClick={() => setMode("login")}>Войти</button>
            </div>
            <form onSubmit={submit}>
              <label>Email</label>
              <input type="email" placeholder="you@example.com" value={email} onChange={e => setEmail(e.target.value)} required />
              <label>Пароль</label>
              <input type="password" placeholder="Минимум 8 символов" value={password} onChange={e => setPassword(e.target.value)} minLength={8} required />
              <button className="submit" type="submit">{mode === "signup" ? "Создать аккаунт" : "Войти"} <ArrowUpRight size={17}/></button>
            </form>
            {notice && <p className="notice">{notice}</p>}
            <div className="secure"><LockKeyhole size={13}/> Защищённое соединение</div>
          </div>
        </div>
      </section>
      <footer><span>© 2026 NEXUS</span><span>MADE FOR REAL CONNECTIONS</span><span>BUILT WITH CARE <span className="heart">✳</span></span></footer>
    </main>
  );
}
