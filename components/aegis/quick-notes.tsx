"use client";

import React, { useMemo, useState } from "react";
import {
  Check,
  Edit3,
  Lock,
  Pin,
  Plus,
  StickyNote,
  Trash2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { usePortfolioContext } from "@/context/portfolio-context";
import type { QuickNote } from "@/lib/portfolio";

function sortQuickNotes(notes: QuickNote[]): QuickNote[] {
  return [...notes].sort((a, b) => {
    const aDone = Boolean(a.done);
    const bDone = Boolean(b.done);
    if (aDone !== bDone) return aDone ? 1 : -1;
    const aPinned = Boolean(a.pinned);
    const bPinned = Boolean(b.pinned);
    if (aPinned !== bPinned) return aPinned ? -1 : 1;
    return String(b.updatedAt || b.createdAt).localeCompare(String(a.updatedAt || a.createdAt));
  });
}

function formatShortDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString("id-ID", {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "";
  }
}

export function VersionDevNotesCard() {
  const { data, setData } = usePortfolioContext();
  const [draft, setDraft] = useState("");
  const [pinOnAdd, setPinOnAdd] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const notes = useMemo(
    () => sortQuickNotes(data.settings.quickNotes ?? []),
    [data.settings.quickNotes],
  );
  const activeCount = useMemo(() => notes.filter((n) => !n.done).length, [notes]);
  const doneCount = useMemo(() => notes.filter((n) => n.done).length, [notes]);

  const updateNotes = (updater: (prev: QuickNote[]) => QuickNote[]) => {
    setData((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        quickNotes: updater(prev.settings.quickNotes ?? []),
      },
    }));
  };

  const handleSubmit = (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text) return;
    const now = new Date().toISOString();
    const newNote: QuickNote = {
      id: `note_${crypto.randomUUID()}`,
      text,
      pinned: pinOnAdd,
      done: false,
      createdAt: now,
      updatedAt: now,
    };
    updateNotes((prev) => [newNote, ...prev]);
    setDraft("");
    setPinOnAdd(false);
  };

  const toggleDone = (id: string) => {
    const now = new Date().toISOString();
    updateNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, done: !n.done, updatedAt: now } : n)),
    );
  };

  const togglePin = (id: string) => {
    const now = new Date().toISOString();
    updateNotes((prev) =>
      prev.map((n) => (n.id === id ? { ...n, pinned: !n.pinned, updatedAt: now } : n)),
    );
  };

  const saveEdit = (id: string) => {
    const text = editDraft.trim();
    if (text) {
      const now = new Date().toISOString();
      updateNotes((prev) =>
        prev.map((n) => (n.id === id ? { ...n, text, updatedAt: now } : n)),
      );
    }
    setEditingId(null);
    setEditDraft("");
  };

  const deleteNote = (id: string) => {
    updateNotes((prev) => prev.filter((n) => n.id !== id));
  };

  const clearDone = () => {
    updateNotes((prev) => prev.filter((n) => !n.done));
  };

  return (
    <Card className="overflow-hidden border-white/10 bg-zinc-950/40">
      <div className="border-b border-white/10 px-5 py-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <StickyNote size={16} className="text-amber-300" />
              <h2 className="text-base font-bold text-white">
                Catatan Pengembangan Pribadi
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                <Lock size={10} />
                Privat (Akun Anda)
              </span>
            </div>
            <p className="mt-0.5 text-xs text-zinc-400">
              Catat ide fitur, perbaikan, atau rencana pengembangan Aegis ke depan agar selalu diingat.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {doneCount > 0 ? (
              <button
                type="button"
                onClick={clearDone}
                className="rounded-md border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition hover:border-rose-400/40 hover:text-rose-300 cursor-pointer"
              >
                Hapus selesai ({doneCount})
              </button>
            ) : null}
            <span className="rounded-md border border-amber-400/25 bg-amber-400/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
              {activeCount} Catatan Aktif
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-5 sm:p-6">
        <form onSubmit={handleSubmit} className="space-y-2.5">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSubmit();
              }
            }}
            rows={3}
            placeholder="Tulis ide pengembangan, fitur yang ingin dibuat, atau hal yang perlu diingat... (Ctrl+Enter untuk simpan)"
            className="w-full resize-y rounded-xl border border-white/10 bg-black/25 px-3.5 py-2.5 text-xs leading-relaxed text-white placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none sm:text-sm"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setPinOnAdd((prev) => !prev)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition cursor-pointer ${
                pinOnAdd
                  ? "border-amber-400/40 bg-amber-400/15 text-amber-200"
                  : "border-white/10 bg-white/5 text-zinc-400 hover:text-zinc-200"
              }`}
            >
              <Pin size={12} />
              <span>{pinOnAdd ? "Prioritas / Pin di Atas" : "Tandai Prioritas (Pin)"}</span>
            </button>
            <button
              type="submit"
              disabled={!draft.trim()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              <Plus size={14} />
              <span>Tambah Catatan</span>
            </button>
          </div>
        </form>

        {notes.length === 0 ? (
          <div className="rounded-xl border border-dashed border-white/10 bg-white/[0.02] px-4 py-8 text-center text-xs text-zinc-500">
            Belum ada catatan pribadi. Tulis rencana pengembangan aplikasi Aegis di atas.
          </div>
        ) : (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {notes.map((note) => {
              const isEditing = editingId === note.id;
              return (
                <div
                  key={note.id}
                  className={`group rounded-xl border p-3.5 transition ${
                    note.done
                      ? "border-white/5 bg-white/[0.02] opacity-60"
                      : note.pinned
                        ? "border-amber-400/30 bg-amber-400/[0.07]"
                        : "border-white/10 bg-white/[0.03] hover:border-white/20"
                  }`}
                >
                  {isEditing ? (
                    <div className="space-y-2">
                      <textarea
                        value={editDraft}
                        onChange={(e) => setEditDraft(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                            e.preventDefault();
                            saveEdit(note.id);
                          }
                        }}
                        rows={3}
                        autoFocus
                        className="w-full resize-y rounded-lg border border-amber-400/40 bg-black/30 px-2.5 py-2 text-xs text-white focus:outline-none"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="rounded-md px-2.5 py-1 text-xs text-zinc-400 hover:text-white cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="button"
                          onClick={() => saveEdit(note.id)}
                          className="rounded-md bg-amber-400 px-2.5 py-1 text-xs font-semibold text-zinc-950 hover:bg-amber-300 cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleDone(note.id)}
                        aria-label={note.done ? "Tandai belum selesai" : "Tandai selesai"}
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border transition cursor-pointer ${
                          note.done
                            ? "border-emerald-400/60 bg-emerald-500/20 text-emerald-300"
                            : "border-zinc-500 hover:border-amber-400"
                        }`}
                      >
                        {note.done ? <Check size={11} /> : null}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p
                          onDoubleClick={() => {
                            setEditingId(note.id);
                            setEditDraft(note.text);
                          }}
                          className={`whitespace-pre-wrap break-words text-xs leading-relaxed sm:text-[13px] ${
                            note.done ? "line-through text-zinc-500" : "text-zinc-100"
                          }`}
                        >
                          {note.text}
                        </p>
                        <div className="mt-2 flex items-center justify-between gap-2">
                          <span className="text-[10px] text-zinc-500">
                            {formatShortDate(note.updatedAt || note.createdAt)}
                            {note.pinned && !note.done ? " • Prioritas" : ""}
                          </span>
                          <div className="flex items-center gap-1 opacity-80 transition group-hover:opacity-100">
                            <button
                              type="button"
                              onClick={() => togglePin(note.id)}
                              title={note.pinned ? "Lepas prioritas" : "Tandai prioritas"}
                              className={`rounded p-1 transition cursor-pointer ${
                                note.pinned
                                  ? "text-amber-300 hover:bg-amber-400/15"
                                  : "text-zinc-400 hover:bg-white/10 hover:text-amber-200"
                              }`}
                            >
                              <Pin size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingId(note.id);
                                setEditDraft(note.text);
                              }}
                              title="Edit catatan"
                              className="rounded p-1 text-zinc-400 transition hover:bg-white/10 hover:text-white cursor-pointer"
                            >
                              <Edit3 size={12} />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteNote(note.id)}
                              title="Hapus catatan"
                              className="rounded p-1 text-zinc-400 transition hover:bg-rose-500/15 hover:text-rose-300 cursor-pointer"
                            >
                              <Trash2 size={12} />
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Card>
  );
}
