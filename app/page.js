import { auth, signIn } from "@/auth";
import Chat from "./Chat";

export default async function Page() {
  const session = await auth();

  if (!session?.user) {
    return (
      <main className="landing">
        <div className="landing-inner">
          <p className="eyebrow">Retrieval augmented generation, end to end</p>
          <h1>Chat with your documents</h1>
          <p className="lede">
            Upload a PDF, ask a question in plain language, and get an answer that shows the
            document and the page it came from. If the answer is not in your files, it says so.
          </p>
          <form
            action={async () => {
              "use server";
              await signIn("google");
            }}
          >
            <button className="google-btn" type="submit">
              <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9 3.5l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.8 6.1C12.3 13.2 17.6 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-2.8-.4-4.1H24v8.3h12.5c-.3 2.1-1.6 5.2-4.6 7.3l7.6 5.9c4.5-4.2 6.6-10.3 6.6-17.4z" />
                <path fill="#FBBC05" d="M10.4 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.8-6.1C.9 16.5 0 20.1 0 24s.9 7.5 2.6 10.8l7.8-6.1z" />
                <path fill="#34A853" d="M24 48c6.2 0 11.5-2 15.5-5.6l-7.6-5.9c-2 1.4-4.8 2.4-7.9 2.4-6.4 0-11.7-3.7-13.6-9.8l-7.8 6.1C6.5 42.6 14.6 48 24 48z" />
              </svg>
              Continue with Google
            </button>
          </form>
          <ul className="notes">
            <li>Your PDFs and the search index stay in this browser. Nothing is stored on a server.</li>
            <li>Three sample documents are loaded so you can try it immediately.</li>
            <li>Answers come only from your files. When they do not contain the answer, it refuses.</li>
          </ul>
        </div>
      </main>
    );
  }

  return (
    <Chat
      user={{
        email: session.user.email,
        name: session.user.name,
        image: session.user.image,
      }}
    />
  );
}
