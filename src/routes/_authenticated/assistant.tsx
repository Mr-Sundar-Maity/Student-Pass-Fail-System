import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bot,
  Check,
  Copy,
  GraduationCap,
  Languages,
  Mic,
  MicOff,
  SendHorizontal,
  Square,
  Trash2,
  User,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { sendChatMessage } from "@/lib/chat.functions";
import {
  chunkForSpeech,
  cleanForSpeech,
  pickBestVoice,
  resolveSpeechLanguage,
  type SpeechLanguagePreference,
  type VoiceGender,
} from "@/lib/speech";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "AI Assistant — Student Pass-Fail System" },
      {
        name: "description",
        content:
          "Chat or talk with an AI that knows your class results, with automatic Hindi and English voices.",
      },
      { property: "og:title", content: "AI Assistant — Student Pass-Fail System" },
      {
        property: "og:description",
        content:
          "Ask anything about your students' results and hear clear Hindi or English answers.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Assistant,
});

type Recognizer = {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
};

type Persona = {
  id: string;
  name: string;
  gender: VoiceGender;
  desc: string;
  pitch: number;
  rate: number;
  preferred: RegExp;
};
const PERSONAS: Persona[] = [
  {
    id: "priya",
    name: "Priya",
    gender: "female",
    desc: "Calm teacher",
    pitch: 1.02,
    rate: 0.98,
    preferred: /swara|neerja|kalpana|heera|zira|samantha/i,
  },
  {
    id: "ananya",
    name: "Ananya",
    gender: "female",
    desc: "Cheerful friend",
    pitch: 1.06,
    rate: 1.03,
    preferred: /veena|lekha|aria|jenny|karen|moira|tessa/i,
  },
  {
    id: "arjun",
    name: "Arjun",
    gender: "male",
    desc: "Clear mentor",
    pitch: 0.98,
    rate: 0.98,
    preferred: /madhur|hemant|david|mark|daniel|alex/i,
  },
  {
    id: "vikram",
    name: "Vikram",
    gender: "male",
    desc: "Deep & slow",
    pitch: 0.92,
    rate: 0.9,
    preferred: /prabhat|ravi|rishi|george|guy|ryan|fred/i,
  },
];
const LANGUAGES: { id: SpeechLanguagePreference; label: string }[] = [
  { id: "auto", label: "Auto" },
  { id: "hi", label: "हिन्दी" },
  { id: "en", label: "English" },
];

let speechRun = 0;

function stopBrowserSpeech() {
  speechRun += 1;
  if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
}

function speak(
  text: string,
  persona: Persona,
  language: SpeechLanguagePreference,
  onEnd?: () => void,
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) {
    onEnd?.();
    return false;
  }
  const synthesis = window.speechSynthesis;
  const clean = cleanForSpeech(text);
  const chunks = chunkForSpeech(clean);
  if (chunks.length === 0) {
    onEnd?.();
    return false;
  }

  const run = ++speechRun;
  synthesis.cancel();
  const utteranceLanguage = resolveSpeechLanguage(clean, language);
  const voice = pickBestVoice(
    synthesis.getVoices(),
    utteranceLanguage,
    persona.gender,
    persona.preferred,
  );
  let finished = false;
  const finish = () => {
    if (finished || run !== speechRun) return;
    finished = true;
    onEnd?.();
  };

  chunks.forEach((chunk, index) => {
    const utterance = new SpeechSynthesisUtterance(chunk);
    utterance.lang = utteranceLanguage;
    if (voice) utterance.voice = voice as SpeechSynthesisVoice;
    utterance.pitch = persona.pitch;
    utterance.rate = persona.rate;
    utterance.volume = 1;
    utterance.onend = index === chunks.length - 1 ? finish : null;
    utterance.onerror = finish;
    synthesis.speak(utterance);
  });
  return true;
}

const SUGGESTIONS = [
  { t: "Kaun kaun fail hai aur kyun?", s: "Class analysis" },
  { t: "Engineering mein pass mark kitna hai?", s: "Rules" },
  { t: "Data Structures ke liye free material batao", s: "Study material" },
  { t: "Mera 7 din ka study plan banao", s: "Planning" },
];

function Assistant() {
  const qc = useQueryClient();
  const send = useServerFn(sendChatMessage);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);
  const [voiceOn, setVoiceOn] = useState(false);
  const [persona, setPersona] = useState<Persona>(PERSONAS[0]!);
  const [language, setLanguage] = useState<SpeechLanguagePreference>("auto");
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceCount, setVoiceCount] = useState(0);
  const recRef = useRef<Recognizer | null>(null);
  const spokenRef = useRef<string | null>(null);

  useEffect(() => {
    const savedPersona = localStorage.getItem("assistant-voice");
    const selected = PERSONAS.find((item) => item.id === savedPersona);
    if (selected) setPersona(selected);
    const savedLanguage = localStorage.getItem("assistant-language");
    if (savedLanguage === "auto" || savedLanguage === "hi" || savedLanguage === "en")
      setLanguage(savedLanguage);
  }, []);

  useEffect(() => {
    if (!("speechSynthesis" in window)) return;
    const updateVoices = () => setVoiceCount(window.speechSynthesis.getVoices().length);
    updateVoices();
    window.speechSynthesis.addEventListener("voiceschanged", updateVoices);
    return () => {
      window.speechSynthesis.removeEventListener("voiceschanged", updateVoices);
      stopBrowserSpeech();
    };
  }, []);

  const messages = useQuery({
    queryKey: ["chat"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("chat_messages")
        .select("id, role, content")
        .order("created_at");
      if (error) throw error;
      return data;
    },
  });

  const mutation = useMutation({
    mutationFn: (content: string) => send({ data: { content } }),
    onSuccess: (result) => {
      if (!result.ok) toast.error(result.error);
    },
    onError: () => toast.error("Message nahi bheja ja saka"),
    onSettled: async () => {
      await qc.invalidateQueries({ queryKey: ["chat"] });
      setPending(null);
      inputRef.current?.focus();
    },
  });

  const clear = useMutation({
    mutationFn: async () => {
      const { data: userData } = await supabase.auth.getUser();
      const { error } = await supabase
        .from("chat_messages")
        .delete()
        .eq("user_id", userData.user?.id ?? "");
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["chat"] }),
  });

  const list = messages.data ?? [];
  useEffect(() => {
    const container = chatScrollRef.current;
    if (container) container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
  }, [list.length, pending]);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);
  useEffect(() => {
    const element = inputRef.current;
    if (!element) return;
    element.style.height = "auto";
    element.style.height = Math.min(element.scrollHeight, 160) + "px";
  }, [text]);

  function say(id: string, content: string) {
    if (speakingId === id) {
      stopBrowserSpeech();
      setSpeakingId(null);
      return;
    }
    setSpeakingId(id);
    const started = speak(content, persona, language, () => setSpeakingId(null));
    if (!started) {
      setSpeakingId(null);
      toast.error("Is browser mein voice playback support nahi hai.");
    }
  }

  useEffect(() => {
    const last = list[list.length - 1];
    if (!last || last.role !== "assistant") return;
    if (spokenRef.current === null) {
      spokenRef.current = last.id;
      return;
    }
    if (spokenRef.current !== last.id) {
      spokenRef.current = last.id;
      if (voiceOn) say(last.id, last.content);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, voiceOn]);

  function choosePersona(selected: Persona) {
    setPersona(selected);
    localStorage.setItem("assistant-voice", selected.id);
    setVoiceOn(true);
    setSpeakingId("preview");
    const preview =
      language === "en"
        ? `Hello, I am ${selected.name}. I can help you in English and Hindi.`
        : `नमस्ते! मैं ${selected.name} हूँ। मैं हिन्दी और English दोनों में आपकी मदद कर ${selected.gender === "female" ? "सकती" : "सकता"} हूँ।`;
    speak(preview, selected, language, () => setSpeakingId(null));
  }

  function chooseLanguage(selected: SpeechLanguagePreference) {
    stopBrowserSpeech();
    setSpeakingId(null);
    setLanguage(selected);
    localStorage.setItem("assistant-language", selected);
  }

  function toggleMic() {
    if (listening) {
      recRef.current?.stop();
      return;
    }
    const browser = window as unknown as {
      SpeechRecognition?: new () => Recognizer;
      webkitSpeechRecognition?: new () => Recognizer;
    };
    const Ctor = browser.SpeechRecognition ?? browser.webkitSpeechRecognition;
    if (!Ctor) {
      toast.error("Is browser mein mic support nahi hai. Chrome try karein.");
      return;
    }
    const recognition = new Ctor();
    recognition.lang = language === "en" ? "en-IN" : "hi-IN";
    recognition.interimResults = false;
    recognition.onresult = (event) => {
      const transcript = event.results[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setVoiceOn(true);
        submit(transcript);
      }
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => {
      setListening(false);
      toast.error("Awaaz samajh nahi aayi, dobara bolein.");
    };
    recRef.current = recognition;
    setListening(true);
    recognition.start();
  }

  function submit(content: string) {
    const clean = content.trim();
    if (!clean || mutation.isPending) return;
    setText("");
    setPending(clean);
    mutation.mutate(clean);
  }

  const languageLabel =
    language === "auto" ? "Hindi + English auto" : language === "hi" ? "Hindi" : "English";

  return (
    <PageShell>
      <section className="mx-auto flex h-[calc(100vh-4rem)] max-w-3xl flex-col px-4 sm:px-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b-2 border-ink py-3">
          <div className="flex items-center gap-3">
            <div className="grid size-10 place-items-center rounded-full border-2 border-ink bg-highlight shadow-ink-sm">
              <GraduationCap className="size-5" />
            </div>
            <div>
              <h1 className="text-xl font-semibold leading-tight">
                Study <span className="marker">Assistant</span>
              </h1>
              <p className="text-xs text-muted-foreground">
                {mutation.isPending ? "typing…" : `Voice: ${persona.name} · ${languageLabel}`}
              </p>
            </div>
          </div>
          <div className="flex gap-1">
            <Button
              variant={voiceOn ? "highlight" : "ghost"}
              size="sm"
              onClick={() => {
                if (voiceOn) {
                  stopBrowserSpeech();
                  setSpeakingId(null);
                }
                setVoiceOn((value) => !value);
              }}
              aria-label={voiceOn ? "Turn auto voice off" : "Turn auto voice on"}
            >
              {voiceOn ? <Volume2 /> : <VolumeX />} Auto voice
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={list.length === 0 || clear.isPending}
              onClick={() => {
                stopBrowserSpeech();
                setSpeakingId(null);
                clear.mutate();
              }}
            >
              <Trash2 /> New chat
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-border py-2">
          <span className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
            <Languages className="size-4" /> Bolne ki bhasha
          </span>
          <div
            className="flex rounded-full border-2 border-ink bg-card p-0.5"
            role="radiogroup"
            aria-label="Voice language"
          >
            {LANGUAGES.map((item) => (
              <button
                key={item.id}
                role="radio"
                aria-checked={language === item.id}
                onClick={() => chooseLanguage(item.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${language === item.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <span className="ml-auto text-xs text-muted-foreground">
            {voiceCount > 0 ? "Device voice ready" : "Voice taiyar ho rahi hai…"}
          </span>
        </div>

        <div
          className="flex gap-2 overflow-x-auto py-2"
          role="radiogroup"
          aria-label="Choose voice"
        >
          {PERSONAS.map((item) => (
            <button
              key={item.id}
              role="radio"
              aria-checked={persona.id === item.id}
              onClick={() => choosePersona(item)}
              className={`flex shrink-0 items-center gap-2 rounded-full border-2 px-3 py-1 text-sm transition ${persona.id === item.id ? "border-ink bg-highlight font-semibold shadow-ink-sm" : "border-border bg-card hover:border-ink"}`}
            >
              <span
                className={`grid size-6 place-items-center rounded-full text-xs font-bold ${item.gender === "female" ? "bg-fail-soft" : "bg-pass-soft"}`}
              >
                {item.gender === "female" ? "♀" : "♂"}
              </span>
              {item.name} <span className="text-xs text-muted-foreground">{item.desc}</span>
            </button>
          ))}
        </div>

        <div ref={chatScrollRef} className="flex-1 space-y-6 overflow-y-auto py-4">
          {list.length === 0 && !pending && (
            <div className="grid place-items-center pt-10 text-center">
              <div className="grid size-16 place-items-center rounded-full border-2 border-ink bg-highlight shadow-ink animate-float">
                <Bot className="size-8" />
              </div>
              <h2 className="mt-4 text-2xl font-semibold">Aaj kya seekhna hai?</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Hindi, English ya Hinglish mein likhiye ya boliye—assistant usi bhasha mein jawab
                dega.
              </p>
              <div className="mt-6 grid w-full max-w-xl gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    key={suggestion.t}
                    onClick={() => submit(suggestion.t)}
                    className="card-ink p-3 text-left transition hover:-translate-y-0.5"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {suggestion.s}
                    </p>
                    <p className="text-sm font-medium">{suggestion.t}</p>
                  </button>
                ))}
              </div>
            </div>
          )}
          {list.map((message) => (
            <Bubble
              key={message.id}
              role={message.role}
              content={message.content}
              speaking={speakingId === message.id}
              onSpeak={() => say(message.id, message.content)}
            />
          ))}
          {pending && <Bubble role="user" content={pending} />}
          {pending && (
            <div className="flex gap-3">
              <Avatar bot />
              <div className="flex items-center gap-1 pt-3">
                {[0, 1, 2].map((index) => (
                  <span
                    key={index}
                    className="size-2 animate-bounce rounded-full bg-foreground/60"
                    style={{ animationDelay: `${index * 150}ms` }}
                  />
                ))}
              </div>
            </div>
          )}
        </div>

        <form
          className="card-ink mb-1 flex items-end gap-2 p-2"
          onSubmit={(event) => {
            event.preventDefault();
            submit(text);
          }}
        >
          <Button
            type="button"
            size="icon"
            variant={listening ? "destructive" : "paper"}
            onClick={toggleMic}
            aria-label={listening ? "Stop listening" : "Speak"}
            className={listening ? "animate-pulse" : ""}
          >
            {listening ? <MicOff /> : <Mic />}
          </Button>
          <textarea
            ref={inputRef}
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                submit(text);
              }
            }}
            rows={1}
            placeholder={listening ? "Hindi ya English boliye…" : "Message Study Assistant…"}
            className="flex-1 resize-none bg-transparent p-2 outline-none"
          />
          {speakingId ? (
            <Button
              type="button"
              size="icon"
              variant="paper"
              onClick={() => {
                stopBrowserSpeech();
                setSpeakingId(null);
              }}
              aria-label="Stop voice"
            >
              <Square />
            </Button>
          ) : null}
          <Button
            type="submit"
            size="icon"
            variant="highlight"
            disabled={!text.trim() || mutation.isPending}
            aria-label="Send"
          >
            <SendHorizontal />
          </Button>
        </form>
        <p className="mb-3 text-center text-xs text-muted-foreground">
          Auto mode reply ki bhasha pehchan leta hai. Voice quality aapke device ki available voices
          par depend karti hai.
        </p>
      </section>
    </PageShell>
  );
}

function Avatar({ bot }: { bot?: boolean }) {
  return (
    <div
      className={`grid size-8 shrink-0 place-items-center rounded-full border-2 border-ink ${bot ? "bg-highlight" : "bg-card"}`}
    >
      {bot ? <Bot className="size-4" /> : <User className="size-4" />}
    </div>
  );
}

function Bubble({
  role,
  content,
  speaking,
  onSpeak,
}: {
  role: string;
  content: string;
  speaking?: boolean;
  onSpeak?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  if (role === "user")
    return (
      <div className="flex justify-end gap-3">
        <div className="max-w-[80%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-primary px-4 py-2 text-primary-foreground">
          {content}
        </div>
      </div>
    );
  return (
    <div className="group flex gap-3">
      <Avatar bot />
      <div className="min-w-0 flex-1">
        <div className="prose prose-sm max-w-none text-foreground [&_*]:text-foreground [&_a]:underline">
          <ReactMarkdown>{content}</ReactMarkdown>
        </div>
        <div className="mt-1 flex gap-1 opacity-70 transition group-hover:opacity-100">
          <Button
            variant="ghost"
            size="sm"
            className="h-7 px-2"
            onClick={() => {
              navigator.clipboard.writeText(content);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            aria-label="Copy"
          >
            {copied ? <Check /> : <Copy />}
          </Button>
          {onSpeak && (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2"
              onClick={onSpeak}
              aria-label={speaking ? "Stop reading" : "Read aloud"}
            >
              {speaking ? <Square /> : <Volume2 />}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
