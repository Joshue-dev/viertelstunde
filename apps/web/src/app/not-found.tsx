import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="grid justify-items-start gap-3 py-16">
      <title>Page not found</title>
      <h1 className="text-3xl font-semibold">This page does not exist</h1>
      <Link href="/" className="text-link underline">
        Go to the start page
      </Link>
    </div>
  );
}
