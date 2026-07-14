"use client";

import React, { useEffect, useState, useRef } from "react";
import { MousePointer2, X } from "lucide-react";

export function ElementHighlighter() {
  const [isActive, setIsActive] = useState(false);
  const hoveredElementRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!isActive) {
      if (hoveredElementRef.current) {
        hoveredElementRef.current.classList.remove("antigravity-highlighter");
        hoveredElementRef.current = null;
      }
      return;
    }

    const handleMouseOver = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Evitar resaltar nuestro propio botón
      if (target.closest("#antigravity-toggle-btn")) return;

      if (hoveredElementRef.current) {
        hoveredElementRef.current.classList.remove("antigravity-highlighter");
      }

      hoveredElementRef.current = target;
      target.classList.add("antigravity-highlighter");
    };

    const handleMouseOut = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      target.classList.remove("antigravity-highlighter");
    };

    const handleClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      // Si hacen clic en el botón de toggle, ignorar
      if (target.closest("#antigravity-toggle-btn")) return;

      e.preventDefault();
      e.stopPropagation();

      const contextoParaIA = {
        etiqueta: target.tagName,
        texto: target.innerText,
        clases: target.className,
        html: target.outerHTML,
      };

      console.log("Contexto capturado:", contextoParaIA);
      alert("Elemento capturado.\nRevisa la consola para ver el contexto.");

      // Limpiar
      target.classList.remove("antigravity-highlighter");
      hoveredElementRef.current = null;
      setIsActive(false);

      // TODO: Abrir tu modal de chat/preguntas pasando 'contextoParaIA'
    };

    document.addEventListener("mouseover", handleMouseOver, true);
    document.addEventListener("mouseout", handleMouseOut, true);
    document.addEventListener("click", handleClick, { capture: true });

    return () => {
      document.removeEventListener("mouseover", handleMouseOver, true);
      document.removeEventListener("mouseout", handleMouseOut, true);
      document.removeEventListener("click", handleClick, { capture: true });
      if (hoveredElementRef.current) {
        hoveredElementRef.current.classList.remove("antigravity-highlighter");
      }
    };
  }, [isActive]);

  return (
    <button
      id="antigravity-toggle-btn"
      onClick={() => setIsActive(!isActive)}
      className={`fixed top-4 right-4 z-[99999] p-3 rounded-full shadow-lg transition-all flex items-center justify-center gap-2 font-semibold text-sm ${
        isActive 
          ? "bg-green-500 hover:bg-green-600 text-white animate-pulse" 
          : "bg-[#1a1a1c] hover:bg-[#28282c] border border-gray-700 text-gray-300"
      }`}
      title={isActive ? "Desactivar Gotero Mágico" : "Activar Gotero Mágico"}
    >
      {isActive ? (
        <>
          <X className="w-5 h-5" />
          <span className="hidden sm:inline">Cancelar Selección</span>
        </>
      ) : (
        <>
          <MousePointer2 className="w-5 h-5" />
          <span className="hidden sm:inline">Capturar Contexto</span>
        </>
      )}
    </button>
  );
}
