"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight,
  Captions,
  Check,
  ChevronRight,
  Download,
  Menu,
  Scissors,
  ShieldCheck,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import { isLandingOnlyModeEnabled } from "@/lib/app-flags";

const FEATURES = [
  { icon: Scissors, title: "Corta sin complicarte", copy: "Marca el inicio y el final directamente sobre la linea de tiempo." },
  { icon: Captions, title: "Subtitulos que obedecen", copy: "Mueve, alarga y cambia el estilo de cada bloque mientras ves el resultado." },
  { icon: Download, title: "Exporta como prefieras", copy: "Descarga el video final o solo los subtitulos con fondo transparente." },
];

const STEPS = [
  ["01", "Suelta tus videos", "Importa archivos individuales o carpetas completas."],
  ["02", "Encuentra el momento", "La IA local transcribe y prepara los clips sin enviar tu material a un proveedor externo."],
  ["03", "Edita y exporta", "Ajusta corte, subtitulos y posicion. Lo demas desaparece de tu camino."],
];

function Brand() {
  return (
    <span className="flex items-center gap-2.5">
      <span className="flex size-8 items-center justify-center bg-[#ef3e2f] text-white">
        <Scissors className="size-4" strokeWidth={2.5} />
      </span>
      <span className="text-lg font-extrabold text-white">Corta</span>
    </span>
  );
}

export default function LandingPage() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const authEnabled = !isLandingOnlyModeEnabled;

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const primaryHref = authEnabled ? "/sign-up" : "/sign-in";

  return (
    <main className="min-h-screen overflow-x-hidden bg-[#0b0b0c] text-white selection:bg-[#ef3e2f] selection:text-white">
      <header className={`fixed inset-x-0 top-0 z-50 border-b transition-colors ${scrolled ? "border-white/10 bg-[#0b0b0c]/95 backdrop-blur-lg" : "border-transparent bg-black/20"}`}>
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="Corta, inicio"><Brand /></Link>
          <nav className="hidden items-center gap-8 md:flex" aria-label="Navegacion principal">
            <a href="#producto" className="text-sm text-white/65 transition hover:text-white">Producto</a>
            <a href="#flujo" className="text-sm text-white/65 transition hover:text-white">Como funciona</a>
            <a href="#privacidad" className="text-sm text-white/65 transition hover:text-white">IA local</a>
          </nav>
          <div className="hidden items-center gap-3 md:flex">
            {authEnabled && <Link href="/sign-in" className="px-3 py-2 text-sm text-white/70 hover:text-white">Entrar</Link>}
            <Link href={primaryHref} className="flex h-9 items-center gap-2 bg-white px-4 text-sm font-bold text-black transition hover:bg-[#ef3e2f] hover:text-white">
              Abrir editor <ArrowRight className="size-4" />
            </Link>
          </div>
          <button type="button" onClick={() => setMenuOpen((open) => !open)} className="flex size-10 items-center justify-center md:hidden" aria-label="Abrir menu">
            {menuOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {menuOpen && (
          <div className="border-t border-white/10 bg-[#0b0b0c] px-5 py-5 md:hidden">
            <a href="#producto" onClick={() => setMenuOpen(false)} className="block border-b border-white/10 py-3 text-sm">Producto</a>
            <a href="#flujo" onClick={() => setMenuOpen(false)} className="block border-b border-white/10 py-3 text-sm">Como funciona</a>
            <a href="#privacidad" onClick={() => setMenuOpen(false)} className="block py-3 text-sm">IA local</a>
            <Link href={primaryHref} className="mt-4 flex h-11 items-center justify-center gap-2 bg-[#ef3e2f] text-sm font-bold">Abrir editor <ArrowRight className="size-4" /></Link>
          </div>
        )}
      </header>

      <section className="relative flex min-h-[92svh] items-end overflow-hidden border-b border-white/10 pt-24">
        <Image src="/corta-hero.png" alt="Creador editando un clip vertical en Corta" fill priority sizes="100vw" className="object-cover object-[62%_center]" />
        <div className="absolute inset-0 bg-[linear-gradient(90deg,rgba(4,4,5,.98)_0%,rgba(4,4,5,.82)_34%,rgba(4,4,5,.18)_68%,rgba(4,4,5,.18)_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-44 bg-[linear-gradient(0deg,#0b0b0c_0%,transparent_100%)]" />
        <div className="relative mx-auto w-full max-w-7xl px-5 pb-16 sm:px-8 sm:pb-20 lg:pb-24">
          <div className="max-w-2xl">
            <div className="mb-7 flex items-center gap-2 text-xs font-bold uppercase text-[#ff6759]"><span className="h-px w-8 bg-[#ef3e2f]" /> Editor de clips con IA local</div>
            <h1 className="max-w-xl text-5xl font-black leading-[.96] sm:text-6xl lg:text-7xl">Corta. Subtitula. Publica.</h1>
            <p className="mt-6 max-w-lg text-base leading-7 text-white/70 sm:text-lg">Convierte tus mejores momentos en clips verticales sin aprender un editor enorme ni entregar tus videos a otra nube.</p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href={primaryHref} className="flex h-12 items-center gap-3 bg-[#ef3e2f] px-6 text-sm font-bold transition hover:bg-[#ff5748]">Crear mi primer clip <ArrowRight className="size-4" /></Link>
              <a href="#producto" className="flex h-12 items-center gap-2 border border-white/25 bg-black/30 px-6 text-sm font-semibold backdrop-blur-sm transition hover:border-white/60">Ver como funciona <ChevronRight className="size-4" /></a>
            </div>
            <div className="mt-9 flex flex-wrap gap-x-6 gap-y-3 text-xs text-white/55">
              <span className="flex items-center gap-2"><Check className="size-4 text-[#ff6759]" /> Sin tarjeta</span>
              <span className="flex items-center gap-2"><Check className="size-4 text-[#ff6759]" /> Archivos y carpetas</span>
              <span className="flex items-center gap-2"><Check className="size-4 text-[#ff6759]" /> Procesamiento local</span>
            </div>
          </div>
        </div>
      </section>

      <section id="producto" className="border-b border-white/10 bg-[#f2f0eb] py-20 text-[#111113] sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <div className="grid gap-12 lg:grid-cols-[.8fr_1.2fr] lg:items-end">
            <div><p className="text-xs font-bold uppercase text-[#d82e20]">Solo lo que importa</p><h2 className="mt-4 max-w-md text-4xl font-black leading-tight sm:text-5xl">Un editor pequeno para terminar rapido.</h2></div>
            <p className="max-w-2xl text-base leading-7 text-black/60 lg:justify-self-end">Corta no intenta reemplazar un estudio profesional. Te da las herramientas precisas para preparar clips, corregir subtitulos y exportar sin perderte entre paneles.</p>
          </div>
          <div className="mt-16 grid border-y border-black/15 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, copy }, index) => (
              <article key={title} className={`py-9 md:px-8 ${index > 0 ? "border-t border-black/15 md:border-l md:border-t-0" : ""}`}>
                <Icon className="size-6 text-[#d82e20]" /><h3 className="mt-8 text-xl font-bold">{title}</h3><p className="mt-3 max-w-xs text-sm leading-6 text-black/60">{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="flujo" className="border-b border-white/10 py-20 sm:py-28">
        <div className="mx-auto grid max-w-7xl gap-14 px-5 sm:px-8 lg:grid-cols-[.8fr_1.2fr]">
          <div className="lg:sticky lg:top-28 lg:self-start"><p className="text-xs font-bold uppercase text-[#ff6759]">Del archivo al resultado</p><h2 className="mt-4 text-4xl font-black sm:text-5xl">Tres pasos. Una sola pantalla.</h2><p className="mt-5 max-w-md text-sm leading-6 text-white/55">Tu flujo se mantiene claro incluso cuando importas una carpeta completa.</p></div>
          <div className="divide-y divide-white/15 border-y border-white/15">
            {STEPS.map(([number, title, copy]) => <article key={number} className="grid gap-4 py-8 sm:grid-cols-[72px_1fr] sm:py-10"><span className="font-mono text-sm text-[#ff6759]">{number}</span><div><h3 className="text-2xl font-bold">{title}</h3><p className="mt-3 max-w-lg text-sm leading-6 text-white/55">{copy}</p></div></article>)}
          </div>
        </div>
      </section>

      <section id="privacidad" className="bg-[#141416] py-20 sm:py-28">
        <div className="mx-auto max-w-7xl px-5 sm:px-8"><div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="max-w-xl"><div className="flex size-12 items-center justify-center border border-[#ef3e2f]/50 bg-[#ef3e2f]/10"><ShieldCheck className="size-6 text-[#ff6759]" /></div><h2 className="mt-7 text-4xl font-black sm:text-5xl">Tu GPU. Tus videos. Tu control.</h2><p className="mt-5 text-base leading-7 text-white/60">La seleccion de momentos y la transcripcion pueden correr en tu propio equipo. Menos dependencia, costos previsibles y tu material donde debe estar.</p></div>
          <div className="border-l-2 border-[#ef3e2f] bg-[#0b0b0c] p-6 sm:p-8"><div className="flex items-center gap-3"><Zap className="size-5 text-[#ff6759]" /><span className="font-mono text-xs uppercase text-white/50">Motor local activo</span></div><div className="mt-8 space-y-5 font-mono text-sm"><div className="flex justify-between border-b border-white/10 pb-3"><span className="text-white/45">Transcripcion</span><span>GPU local</span></div><div className="flex justify-between border-b border-white/10 pb-3"><span className="text-white/45">Analisis</span><span>Ollama</span></div><div className="flex justify-between border-b border-white/10 pb-3"><span className="text-white/45">Render</span><span>FFmpeg</span></div><div className="flex justify-between"><span className="text-white/45">Estado</span><span className="text-emerald-400">Listo</span></div></div></div>
        </div></div>
      </section>

      <section className="border-y border-white/10 bg-[#ef3e2f] py-16 text-white sm:py-20"><div className="mx-auto flex max-w-7xl flex-col justify-between gap-8 px-5 sm:px-8 lg:flex-row lg:items-end"><div><Sparkles className="size-6" /><h2 className="mt-5 max-w-3xl text-4xl font-black leading-tight sm:text-5xl">Tu siguiente clip ya esta en esa carpeta.</h2></div><Link href={primaryHref} className="flex h-12 shrink-0 items-center justify-center gap-3 bg-white px-6 text-sm font-bold text-black transition hover:bg-black hover:text-white">Empezar ahora <ArrowRight className="size-4" /></Link></div></section>

      <footer className="bg-[#0b0b0c] py-8"><div className="mx-auto flex max-w-7xl flex-col gap-5 px-5 sm:flex-row sm:items-center sm:justify-between sm:px-8"><Brand /><p className="text-xs text-white/40">Editor de clips con IA local. {new Date().getFullYear()}</p></div></footer>
    </main>
  );
}
