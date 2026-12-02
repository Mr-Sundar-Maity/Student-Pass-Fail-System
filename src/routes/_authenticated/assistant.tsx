import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, Check, Copy, GraduationCap, SendHorizontal, Trash2, User } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";
import { PageShell } from "@/components/site/PageShell";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { sendChatMessage } from "@/lib/chat.functions";

export const Route = createFileRoute("/_authenticated/assistant")({
  head: () => ({
    meta: [
      { title: "Study Assistant — Student Pass-Fail System" },
      {
        name: "description",
        content: "Chat in English with an AI assistant that understands your class results.",
      },
      { property: "og:title", content: "Study Assistant — Student Pass-Fail System" },
      {
        property: "og:description",
        content: "Ask questions in English about your students' results and study plans.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Assistant,
});

const SUGGESTIONS = [
  { t: "Who is failing and why?", s: "Class analysis" },
  { t: "What is the passing mark for engineering?", s: "Rules" },
  { t: "Suggest free study resources for Data Structures", s: "Study material" },
  { t: "Create a 7-day study plan for me", s: "Planning" },
];

function Assistant() {
  const qc = useQueryClient();
  const send = useServerFn(sendChatMessage);
  const [text, setText] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const chatScrollRef = useRef<HTMLDivElement>(null);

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
    onError: () => toast.error("Message could not be sent. Please try again."),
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

  function submit(content: string) {
    const clean = content.trim();
    if (!clean || mutation.isPending) return;
    setText("");
    setPending(clean);
    mutation.mutate(clean);
  }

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
              <p className="text-xs text-muted-foreground">English only</p>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={list.length === 0 || clear.isPending}
            onClick={() => clear.mutate()}
          >
            <Trash2 /> New chat
          </Button>
        </div>

        <div ref={chatScrollRef} className="flex-1 space-y-6 overflow-y-auto py-4">
          {list.length === 0 && !pending && (
            <div className="grid place-items-center pt-10 text-center">
              <div className="grid size-16 place-items-center rounded-full border-2 border-ink bg-highlight shadow-ink animate-float">
                <Bot className="size-8" />
              </div>
              <h2 className="mt-4 text-2xl font-semibold">What would you like to learn today?</h2>
              <p className="mt-1 max-w-sm text-sm text-muted-foreground">
                Ask your questions in English, and the assistant will reply in English.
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
            <Bubble key={message.id} role={message.role} content={message.content} />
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
            placeholder="Message Study Assistant..."
            className="flex-1 resize-none bg-transparent p-2 outline-none"
          />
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
          The Study Assistant responds in English.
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

function Bubble({ role, content }: { role: string; content: string }) {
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
        </div>
      </div>
    </div>
  );
}
