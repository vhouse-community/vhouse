import Link from "next/link";

export default function NotFound() {
  return (
    <div className="shell" style={{ paddingBlock: 80 }}>
      <h1>Page not found.</h1>
      <Link className="button primary" href="/">Back to home</Link>
    </div>
  );
}
