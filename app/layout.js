import "./globals.css";

export const metadata = {
  title: "Chat with your documents",
  description: "Upload PDFs, ask questions, get answers with the page they came from.",
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f172a",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
