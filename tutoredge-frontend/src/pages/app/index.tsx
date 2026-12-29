import { useState } from "react";
import Head from "next/head";
import {
  Download,
  ShieldCheck,
  Smartphone,
  CalendarDays,
  HardDrive,
  AlertTriangle,
  Send,
  CheckCircle2,
  Mail,
  Phone,
} from "lucide-react";
import toast from "react-hot-toast";

import apiClient from "@/lib/apiClient";
import NavBar from "@/components/navbar/NavBar";
import Footer from "@/components/landing/Footer";
import { appRelease } from "@/data/appRelease";

const STEPS = [
  "Download the Tutvex Beta APK with the button above.",
  "Open the downloaded file (from the notification or your Downloads folder).",
  "If Android asks, allow installation from this source (your browser or file manager).",
  "Tap Install.",
  "Open Tutvex and log in with your Tutvex account, or register.",
  "Use the app as you normally would: classes, tests, dashboards.",
  "Tell us about any bug or idea with the feedback form below.",
];

const TOPICS = [
  "Login problem",
  "App crash",
  "Slow loading",
  "Design / screen issue",
  "Online class issue",
  "Test or quiz issue",
  "Suggestion for a new feature",
  "Something else",
];

type Feedback = { name: string; email: string; phone: string; role: string; topic: string; device: string; message: string };

const EMPTY: Feedback = { name: "", email: "", phone: "", role: "Student / parent", topic: "Login problem", device: "", message: "" };

export default function AppDownloadPage() {
  const [form, setForm] = useState<Feedback>(EMPTY);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);

  const set = (key: keyof Feedback) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    const problem =
      form.name.trim().length < 2 ? "Please enter your name."
      : !/^\S+@\S+\.\S+$/.test(form.email.trim()) ? "Please enter a valid e-mail address."
      : form.message.trim().length < 10 ? "Please describe the problem or idea in a few words."
      : null;
    if (problem) {
      toast.error(problem);
      return;
    }
    setSending(true);
    try {
      // Goes to the same inbox as the contact form (Admin › Contacts), marked as app feedback.
      await apiClient.post("/contact", {
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim() || undefined,
        message:
          `[Android beta ${appRelease.versionName} feedback]\n` +
          `Topic: ${form.topic}\nI am a: ${form.role}\nPhone model: ${form.device.trim() || "not given"}\n\n` +
          form.message.trim().slice(0, 3000),
      });
      setSent(true);
      setForm(EMPTY);
    } catch {
      toast.error("Could not send your feedback. Please try again, or e-mail us.");
    } finally {
      setSending(false);
    }
  };

  const field = "w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";
  const label = "mb-1.5 block text-sm font-medium text-gray-700";

  return (
    <>
      <Head>
        <title>Tutvex Android App (Beta) – Download</title>
        <meta name="description" content="Download the Tutvex Android beta app for invited students, parents and tutors." />
        {/* An invite-only beta: keep it out of search results. */}
        <meta name="robots" content="noindex, nofollow" />
        <link rel="canonical" href="https://tutvex.com/app" />
      </Head>
      <NavBar />

      <main className="bg-gradient-to-b from-indigo-50 via-white to-white">
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-4 pb-10 pt-28 sm:pt-32">
          <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-700 via-indigo-600 to-purple-600 p-6 text-white shadow-xl sm:p-10">
            <div className="flex flex-col gap-8 md:flex-row md:items-center">
              <div className="flex-1">
                <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide">
                  <ShieldCheck size={14} aria-hidden="true" /> Invite-only beta
                </span>
                <div className="mt-4 flex items-center gap-4">
                  <img src="/favicon.ico" alt="Tutvex logo" width={56} height={56} className="h-14 w-14 rounded-2xl bg-white p-2" />
                  <div>
                    <h1 className="text-3xl font-bold sm:text-4xl">Tutvex for Android</h1>
                    <p className="text-sm text-indigo-100">{appRelease.label} · version {appRelease.versionName}</p>
                  </div>
                </div>
                <p className="mt-4 max-w-xl text-indigo-50">
                  Live one-to-one classes, tests and exams, assignments, fees and your dashboard, in one app for students, parents and tutors.
                </p>
                <a
                  href={appRelease.downloadUrl}
                  download={appRelease.fileName}
                  className="mt-6 inline-flex w-full items-center justify-center gap-3 rounded-2xl bg-white px-6 py-4 text-base font-bold text-indigo-700 shadow-lg transition hover:bg-indigo-50 sm:w-auto"
                >
                  <Download size={20} aria-hidden="true" /> Download APK ({appRelease.sizeMb} MB)
                </a>
                <p className="mt-3 text-xs text-indigo-100">Android only. Not yet on Google Play.</p>
              </div>
              <dl className="grid flex-1 grid-cols-2 gap-3 text-sm">
                {[
                  { icon: Smartphone, k: "Works on", v: appRelease.minAndroid },
                  { icon: HardDrive, k: "File size", v: `${appRelease.sizeMb} MB` },
                  { icon: CalendarDays, k: "Released", v: appRelease.releaseDate },
                  { icon: ShieldCheck, k: "Version", v: `${appRelease.versionName} (build ${appRelease.versionCode})` },
                ].map(({ icon: Icon, k, v }) => (
                  <div key={k} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
                    <Icon size={18} aria-hidden="true" className="mb-2 text-indigo-100" />
                    <dt className="text-xs text-indigo-100">{k}</dt>
                    <dd className="font-semibold">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div role="note" className="mt-6 flex gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <AlertTriangle size={20} aria-hidden="true" className="mt-0.5 shrink-0" />
            <p>
              <strong>This is a beta version.</strong> It is shared with a small group of testers and may contain bugs. Please do not forward the link. Your Tutvex account and data are the same as on the website.
            </p>
          </div>
        </section>

        {/* Install steps */}
        <section className="mx-auto max-w-5xl px-4 py-8" aria-labelledby="install">
          <h2 id="install" className="text-2xl font-bold text-gray-900">How to install</h2>
          <ol className="mt-5 grid gap-3 sm:grid-cols-2">
            {STEPS.map((step, i) => (
              <li key={step} className="flex gap-4 rounded-2xl border border-gray-100 bg-white p-4 shadow-sm">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-sm font-bold text-white">{i + 1}</span>
                <span className="text-sm text-gray-700">{step}</span>
              </li>
            ))}
          </ol>
          <details className="mt-5 rounded-2xl border border-gray-100 bg-white p-4 text-sm text-gray-600">
            <summary className="cursor-pointer font-medium text-gray-800">Check that the file is genuine (optional)</summary>
            <p className="mt-3">Package: <code>{appRelease.packageName}</code></p>
            <p className="mt-1 break-all">SHA-256: <code>{appRelease.sha256}</code></p>
          </details>
        </section>

        {/* Feedback */}
        <section className="mx-auto max-w-5xl px-4 pb-20 pt-8" aria-labelledby="feedback">
          <div className="grid gap-8 md:grid-cols-5">
            <div className="md:col-span-2">
              <h2 id="feedback" className="text-2xl font-bold text-gray-900">Report a bug or share an idea</h2>
              <p className="mt-3 text-sm text-gray-600">
                Tell us what went wrong, on which screen, and what you expected. The Tutvex team reads every message during the beta.
              </p>
              <ul className="mt-5 space-y-3 text-sm text-gray-700">
                <li className="flex items-center gap-3"><Mail size={16} aria-hidden="true" className="text-indigo-600" /><a className="hover:underline" href="mailto:Tutvex@gmail.com">Tutvex@gmail.com</a></li>
                <li className="flex items-center gap-3"><Phone size={16} aria-hidden="true" className="text-indigo-600" /><a className="hover:underline" href="tel:+919305275932">+91 93052 75932</a></li>
              </ul>
            </div>

            <div className="md:col-span-3">
              {sent ? (
                <div role="status" className="rounded-3xl border border-emerald-200 bg-emerald-50 p-8 text-center">
                  <CheckCircle2 size={40} aria-hidden="true" className="mx-auto text-emerald-600" />
                  <h3 className="mt-3 text-lg font-semibold text-emerald-900">Thank you, we have your feedback.</h3>
                  <button type="button" onClick={() => setSent(false)} className="mt-4 text-sm font-semibold text-emerald-700 underline">
                    Send another
                  </button>
                </div>
              ) : (
                <form onSubmit={submit} noValidate className="space-y-4 rounded-3xl border border-gray-100 bg-white p-6 shadow-sm">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="fb-name" className={label}>Your name</label>
                      <input id="fb-name" className={field} value={form.name} onChange={set("name")} autoComplete="name" maxLength={80} required />
                    </div>
                    <div>
                      <label htmlFor="fb-email" className={label}>E-mail</label>
                      <input id="fb-email" type="email" className={field} value={form.email} onChange={set("email")} autoComplete="email" maxLength={120} required />
                    </div>
                    <div>
                      <label htmlFor="fb-phone" className={label}>Phone (optional)</label>
                      <input id="fb-phone" type="tel" className={field} value={form.phone} onChange={set("phone")} autoComplete="tel" maxLength={20} />
                    </div>
                    <div>
                      <label htmlFor="fb-role" className={label}>I am a</label>
                      <select id="fb-role" className={field} value={form.role} onChange={set("role")}>
                        <option>Student / parent</option>
                        <option>Tutor</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="fb-topic" className={label}>What is it about?</label>
                      <select id="fb-topic" className={field} value={form.topic} onChange={set("topic")}>
                        {TOPICS.map((t) => <option key={t}>{t}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="fb-device" className={label}>Phone model (optional)</label>
                      <input id="fb-device" className={field} value={form.device} onChange={set("device")} placeholder="e.g. Redmi Note 12" maxLength={60} />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="fb-message" className={label}>What happened?</label>
                    <textarea id="fb-message" className={`${field} min-h-[130px]`} value={form.message} onChange={set("message")} maxLength={3000} required />
                  </div>
                  <button
                    type="submit"
                    disabled={sending}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 px-6 py-3.5 text-sm font-bold text-white transition hover:bg-indigo-700 disabled:opacity-60"
                  >
                    <Send size={16} aria-hidden="true" /> {sending ? "Sending…" : "Send feedback"}
                  </button>
                </form>
              )}
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </>
  );
}
