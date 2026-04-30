export const metadata = {
  title: 'Storytime',
  description: 'AI bedtime stories for kids',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0 }}>{children}</body>
    </html>
  );
}
