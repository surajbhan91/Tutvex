import Head from "next/head";
import Link from "next/link";
import { Video, Download, ShieldCheck } from "lucide-react";

import NavBar from "@/components/navbar/NavBar";
import Footer from "@/components/landing/Footer";

/**
 * Where a shared class link lands when it is opened in a browser instead of the Tutvex app.
 * Live classes run in the app; this page only explains how to get in. It shows nothing about
 * the class itself, so the link gives nothing away to someone it was not meant for.
 */
export default function LiveClassLinkPage() {
  return (
    <>
      <Head>
        <title>Join your live class | Tutvex</title>
        <meta name="robots" content="noindex,nofollow" />
      </Head>
      <NavBar />
      <main className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl bg-indigo-600 text-white">
          <Video size={32} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900">Your tutor has invited you to a live class</h1>
        <p className="mt-3 text-gray-600">
          Live classes open in the Tutvex Android app. Open the app, sign in with the parent account, and tap
          <strong> Live classes</strong>. The <strong>Join class</strong> button appears as soon as your tutor starts.
        </p>
        <Link
          href="/app"
          className="mt-8 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 font-semibold text-white hover:bg-indigo-700"
        >
          <Download size={18} /> Get the Tutvex app
        </Link>
        <p className="mt-6 flex items-center justify-center gap-2 text-sm text-gray-500">
          <ShieldCheck size={16} /> Only the tutor and the student&apos;s parent can enter a class.
        </p>
      </main>
      <Footer />
    </>
  );
}
