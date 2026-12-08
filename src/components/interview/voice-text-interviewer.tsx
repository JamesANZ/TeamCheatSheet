/**
 * @title Simultaneous Voice + Text Virtual Interviewer
 * @notice Lets card creators talk over mic, type/paste bookmarks & text, or use both simultaneously.
 */
"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { UIMessage } from "ai";
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Loader2,
  Paperclip,
} from "lucide-react";
import {
  DocumentAttachments,
  filesToAttachedDocuments,
  type AttachedDocument,
} from "@/components/connectors/document-attachments";
import { FormattedText } from "@/components/ui/formatted-text";
import { voiceCaptureReducer } from "@/lib/state/machines";

interface BrowserSpeechRecognitionEvent {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: {
      isFinal: boolean;
      [altIndex: number]: { transcript: string };
    };
  };
}

interface BrowserSpeechRecognition {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: BrowserSpeechRecognitionEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

interface VoiceTextInterviewerProps {
  starterPrompt: string;
  messages: UIMessage[];
  chatStatus: string;
  onSendMessage: (text: string) => void;
  attachedDocs?: AttachedDocument[];
  onAttachedDocsChange?: (docs: AttachedDocument[]) => void;
}

export function VoiceTextInterviewer({
  starterPrompt,
  messages,
  chatStatus,
  onSendMessage,
  attachedDocs = [],
  onAttachedDocsChange,
}: VoiceTextInterviewerProps) {
  const [textInput, setTextInput] = useState("");
  const [showAttach, setShowAttach] = useState(false);
  const [composeDragging, setComposeDragging] = useState(false);
  const [interimSpeech, setInterimSpeech] = useState("");
  const [capture, dispatchCapture] = useReducer(voiceCaptureReducer, {
    phase: "idle",
    hint: null,
  });
  const micActive = capture.phase === "listening";
  const transcribingClip = capture.phase === "transcribing";
  const voiceHint = capture.hint;
  const [voiceOutputEnabled, setVoiceOutputEnabled] = useState(true);
  const [autoSendVoice, setAutoSendVoice] = useState(false);

  const recognitionRef = useRef<BrowserSpeechRecognition | null>(null);
  const shouldKeepListeningRef = useRef(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const composeDragDepthRef = useRef(0);
  const autoSendTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestTextRef = useRef("");
  const userTypingFocusedRef = useRef(false);
  const lastSpokenMsgIdRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  latestTextRef.current = textInput;

  // Auto-scroll messages smoothly
  useEffect(() => {
    const el = scrollContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, interimSpeech, chatStatus]);

  const stopAiSpeech = useCallback(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
  }, []);

  const speakTextOutLoud = useCallback(
    (text: string) => {
      if (
        !voiceOutputEnabled ||
        typeof window === "undefined" ||
        !("speechSynthesis" in window)
      ) {
        return;
      }
      const clean = text.replace(/[*#`_~]/g, "").trim();
      if (!clean) return;

      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(clean);
      utterance.rate = 1.03;

      const voices = window.speechSynthesis.getVoices();
      const preferred =
        voices.find((v) =>
          /Samantha|Daniel|Karen|Google US English/i.test(v.name),
        ) || voices.find((v) => v.lang.startsWith("en"));
      if (preferred) {
        utterance.voice = preferred;
      }
      window.speechSynthesis.speak(utterance);
    },
    [voiceOutputEnabled],
  );

  // Speak completed assistant replies when mic or voice output is active
  useEffect(() => {
    if (!micActive || !voiceOutputEnabled || chatStatus !== "ready") return;
    if (messages.length === 0) return;

    const last = messages[messages.length - 1];
    if (last.role !== "assistant" || last.id === lastSpokenMsgIdRef.current) {
      return;
    }

    const fullText = (last.parts || [])
      .filter((p): p is { type: "text"; text: string } => p.type === "text")
      .map((p) => p.text)
      .join(" ")
      .trim();

    if (fullText) {
      lastSpokenMsgIdRef.current = last.id;
      speakTextOutLoud(fullText);
    }
  }, [messages, chatStatus, micActive, voiceOutputEnabled, speakTextOutLoud]);

  const submitCurrentTurn = useCallback(
    (overrideText?: string) => {
      if (autoSendTimerRef.current) {
        clearTimeout(autoSendTimerRef.current);
        autoSendTimerRef.current = null;
      }
      const finalPayload = (overrideText ?? latestTextRef.current).trim();
      if (!finalPayload || chatStatus !== "ready") return;

      stopAiSpeech();
      onSendMessage(finalPayload);
      setTextInput("");
      setInterimSpeech("");
    },
    [chatStatus, onSendMessage, stopAiSpeech],
  );

  const stopListening = useCallback(() => {
    shouldKeepListeningRef.current = false;
    dispatchCapture({ type: "stop" });
    setInterimSpeech("");

    if (autoSendTimerRef.current) {
      clearTimeout(autoSendTimerRef.current);
      autoSendTimerRef.current = null;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.onend = null;
        recognitionRef.current.stop();
      } catch {
        // Ignore stop errors
      }
      recognitionRef.current = null;
    }

    if (
      mediaRecorderRef.current &&
      mediaRecorderRef.current.state !== "inactive"
    ) {
      mediaRecorderRef.current.stop();
    }
  }, []);

  useEffect(() => {
    return () => {
      stopListening();
      stopAiSpeech();
    };
  }, [stopListening, stopAiSpeech]);

  const startListening = async () => {
    stopAiSpeech();

    const SpeechRecognitionCtor =
      typeof window !== "undefined"
        ? (
            window as unknown as {
              SpeechRecognition?: new () => BrowserSpeechRecognition;
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).SpeechRecognition ||
          (
            window as unknown as {
              webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
            }
          ).webkitSpeechRecognition
        : undefined;

    if (SpeechRecognitionCtor) {
      try {
        const recognition = new SpeechRecognitionCtor();
        recognition.continuous = true;
        recognition.interimResults = true;
        recognition.lang = "en-US";

        recognition.onresult = (event: BrowserSpeechRecognitionEvent) => {
          stopAiSpeech();
          let finalChunk = "";
          let interimChunk = "";

          for (let i = event.resultIndex; i < event.results.length; i++) {
            const res = event.results[i];
            const transcript = res[0]?.transcript || "";
            if (res.isFinal) {
              finalChunk += transcript + " ";
            } else {
              interimChunk += transcript;
            }
          }

          setInterimSpeech(interimChunk);

          if (finalChunk.trim()) {
            setTextInput((prev) => {
              const sep = prev && !prev.endsWith(" ") ? " " : "";
              const updated = `${prev}${sep}${finalChunk.trim()}`;
              latestTextRef.current = updated;
              return updated;
            });

            if (autoSendVoice && !userTypingFocusedRef.current) {
              if (autoSendTimerRef.current) {
                clearTimeout(autoSendTimerRef.current);
              }
              autoSendTimerRef.current = setTimeout(() => {
                submitCurrentTurn();
              }, 1700);
            }
          }
        };

        recognition.onerror = (e: { error: string }) => {
          if (e.error === "not-allowed") {
            shouldKeepListeningRef.current = false;
            dispatchCapture({
              type: "block",
              hint: "Microphone permission was blocked. Allow mic access in your browser bar.",
            });
            if (recognitionRef.current) {
              try {
                recognitionRef.current.onend = null;
                recognitionRef.current.stop();
              } catch {
                // Ignore stop errors
              }
              recognitionRef.current = null;
            }
          }
        };

        recognition.onend = () => {
          if (shouldKeepListeningRef.current) {
            try {
              recognition.start();
            } catch {
              // Ignore rapid restart
            }
          }
        };

        recognitionRef.current = recognition;
        shouldKeepListeningRef.current = true;
        recognition.start();
        dispatchCapture({ type: "listen" });

        if (messages.length === 0 && voiceOutputEnabled) {
          speakTextOutLoud(starterPrompt);
        }
        return;
      } catch {
        // Fall through to MediaRecorder fallback
      }
    }

    // Fallback: MediaRecorder + server transcription
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      audioChunksRef.current = [];

      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) audioChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(audioChunksRef.current, { type: "audio/webm" });
        if (blob.size < 500) return;

        dispatchCapture({ type: "transcribe-start" });
        try {
          const fd = new FormData();
          fd.append("audio", blob, "voice.webm");
          const res = await fetch("/api/interview/transcribe", {
            method: "POST",
            body: fd,
          });
          const data = await res.json();
          if (res.ok && data.text) {
            setTextInput((prev) =>
              prev ? `${prev} ${data.text}` : String(data.text),
            );
          }
        } finally {
          dispatchCapture({ type: "transcribe-end" });
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      dispatchCapture({ type: "listen" });
    } catch {
      dispatchCapture({
        type: "block",
        hint: "Could not access microphone. Check browser mic permissions or continue typing below.",
      });
    }
  };

  const handleToggleMic = () => {
    if (micActive) {
      stopListening();
    } else {
      startListening();
    }
  };

  return (
    <div className="flex h-full min-h-[380px] flex-col justify-between p-5">
      {/* Voice + Text Controls Bar */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl ring-1 ring-black/[0.06] bg-surface-subtle px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleMic}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              micActive
                ? "bg-clay-600 text-white shadow-2xs hover:bg-clay-700"
                : "bg-brand-600 text-white shadow-2xs hover:bg-brand-700"
            }`}
          >
            {micActive ? (
              <>
                <span className="h-2 w-2 animate-ping rounded-full bg-white" />
                <MicOff className="h-3.5 w-3.5" />
                Listening (Click to Stop)
              </>
            ) : (
              <>
                <Mic className="h-3.5 w-3.5" />
                Talk by Voice
              </>
            )}
          </button>

          {micActive && (
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl ring-1 ring-black/[0.06] bg-surface px-2.5 py-1 text-[11px] font-medium text-ink">
              <input
                type="checkbox"
                checked={autoSendVoice}
                onChange={(e) => setAutoSendVoice(e.target.checked)}
                className="rounded border-black/[0.12] text-brand-600"
              />
              Auto-send on pause
            </label>
          )}
        </div>

        <div className="flex items-center gap-2">
          <span className="hidden text-[11px] text-ink-muted sm:inline">
            Speak, type, or paste links at the same time
          </span>
          <button
            type="button"
            onClick={() => {
              const next = !voiceOutputEnabled;
              setVoiceOutputEnabled(next);
              if (!next) stopAiSpeech();
            }}
            title={
              voiceOutputEnabled
                ? "AI voice replies enabled"
                : "AI voice replies muted"
            }
            className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
              voiceOutputEnabled
                ? "border-brand-200 bg-brand-50 text-brand-700"
                : "border-black/[0.06] bg-surface text-ink-muted"
            }`}
          >
            {voiceOutputEnabled ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
            {voiceOutputEnabled ? "AI Audio On" : "Muted"}
          </button>
        </div>
      </div>

      {voiceHint && (
        <div className="mb-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {voiceHint}
        </div>
      )}

      {/* Conversation Feed */}
      <div
        ref={scrollContainerRef}
        className="flex-1 space-y-3 overflow-y-auto pr-1"
      >
        <div className="rounded-xl border border-brand-200 bg-brand-50/60 p-4">
          <div className="text-[11px] font-semibold text-brand-700">
            AI Interviewer
          </div>
          <p className="mt-1 text-sm leading-relaxed whitespace-pre-wrap text-ink">
            {starterPrompt}
          </p>
        </div>

        {messages.map((m) => {
          const text = (m.parts || [])
            .filter(
              (p): p is { type: "text"; text: string } => p.type === "text",
            )
            .map((p) => p.text)
            .join("");
          return (
            <div
              key={m.id}
              className={`rounded-xl p-3.5 ${
                m.role === "user"
                  ? "ml-8 bg-ink text-sm text-white"
                  : "mr-8 border border-black/[0.06] bg-surface-subtle"
              }`}
            >
              <div
                className={`mb-1 text-[11px] font-semibold ${
                  m.role === "user" ? "text-stone-300" : "text-brand-700"
                }`}
              >
                {m.role === "user" ? "You" : "AI Interviewer"}
              </div>
              {m.role === "user" ? (
                <p className="whitespace-pre-wrap leading-relaxed">{text}</p>
              ) : (
                <FormattedText text={text} />
              )}
            </div>
          );
        })}

        {(chatStatus === "submitted" || chatStatus === "streaming") && (
          <div className="flex items-center gap-2 text-xs text-ink-muted">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand-600" />
            Thinking...
          </div>
        )}
      </div>

      {/* Live Voice + Text Compose Box */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const combined = [textInput.trim(), interimSpeech.trim()]
            .filter(Boolean)
            .join(" ");
          submitCurrentTurn(combined);
        }}
        onDragEnter={(event) => {
          if (!onAttachedDocsChange) return;
          if (![...event.dataTransfer.types].includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          composeDragDepthRef.current += 1;
          setComposeDragging(true);
          setShowAttach(true);
        }}
        onDragOver={(event) => {
          if (!onAttachedDocsChange) return;
          if (![...event.dataTransfer.types].includes("Files")) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => {
          if (!onAttachedDocsChange) return;
          event.preventDefault();
          event.stopPropagation();
          composeDragDepthRef.current = Math.max(
            0,
            composeDragDepthRef.current - 1,
          );
          if (composeDragDepthRef.current === 0) setComposeDragging(false);
        }}
        onDrop={async (event) => {
          if (!onAttachedDocsChange) return;
          event.preventDefault();
          event.stopPropagation();
          composeDragDepthRef.current = 0;
          setComposeDragging(false);
          const { docs: next } = await filesToAttachedDocuments(
            event.dataTransfer.files,
          );
          if (next.length === 0) return;
          onAttachedDocsChange([...attachedDocs, ...next]);
          setShowAttach(true);
        }}
        className={`mt-3 border-t border-black/[0.06] pt-3 transition ${
          composeDragging
            ? "rounded-xl bg-brand-50/70 ring-2 ring-brand-400"
            : ""
        }`}
      >
        {(interimSpeech || transcribingClip) && (
          <div className="mb-2 flex items-center gap-2 rounded-lg bg-brand-50 px-3 py-1.5 text-xs text-brand-800">
            <Loader2 className="h-3 w-3 animate-spin shrink-0" />
            <span className="truncate">
              {transcribingClip
                ? "Transcribing voice clip..."
                : `Hearing: "${interimSpeech}"`}
            </span>
          </div>
        )}

        {composeDragging && (
          <p className="mb-2 text-center text-[11px] font-semibold text-brand-800">
            Drop FAQ documents here to attach them to this card
          </p>
        )}

        {onAttachedDocsChange && (showAttach || attachedDocs.length > 0) && (
          <div className="mb-2">
            <DocumentAttachments
              docs={attachedDocs}
              onChange={onAttachedDocsChange}
              compact
              heading="FAQ documents for this card"
              hint="Drag and drop briefs here, or click Attach. They save onto the Skill Card."
            />
          </div>
        )}

        <div className="flex gap-2">
          {onAttachedDocsChange && (
            <button
              type="button"
              onClick={() => setShowAttach((value) => !value)}
              className={`inline-flex items-center justify-center rounded-lg border px-2.5 ${
                attachedDocs.length > 0 || showAttach || composeDragging
                  ? "border-brand-300 bg-brand-50 text-brand-800"
                  : "border-black/[0.12] text-ink-muted hover:text-ink"
              }`}
              title="Attach documents"
              aria-label="Attach documents"
            >
              <Paperclip className="h-4 w-4" />
              {attachedDocs.length > 0 && (
                <span className="ml-1 text-[11px] font-semibold">
                  {attachedDocs.length}
                </span>
              )}
            </button>
          )}
          <textarea
            rows={2}
            value={textInput}
            onFocus={() => {
              userTypingFocusedRef.current = true;
            }}
            onBlur={() => {
              userTypingFocusedRef.current = false;
            }}
            onChange={(e) => {
              stopAiSpeech();
              setTextInput(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                const combined = [textInput.trim(), interimSpeech.trim()]
                  .filter(Boolean)
                  .join(" ");
                submitCurrentTurn(combined);
              }
            }}
            placeholder={
              micActive
                ? "Speak naturally while pasting repo names, links, or notes right here..."
                : "Type here, drag docs onto this box, or use the paperclip..."
            }
            className="flex-1 resize-none rounded-lg border border-black/[0.12] bg-surface px-3 py-2 text-sm text-ink placeholder:text-ink-muted focus:border-brand-600 focus:outline-none"
          />
          <button
            type="submit"
            disabled={
              (!textInput.trim() && !interimSpeech.trim()) ||
              chatStatus !== "ready"
            }
            className="inline-flex items-center justify-center rounded-full bg-brand-600 px-4 text-white transition hover:bg-brand-700 disabled:opacity-40"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </form>
    </div>
  );
}
