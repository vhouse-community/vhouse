import Link from "next/link";

export default function NotFound() {
  return (
    <div className="shell" style={{ paddingBlock: 80 }}>
      <h1>این صفحه پیدا نشد.</h1>
      <Link className="button primary" href="/">برگشت به خانه</Link>
    </div>
  );
}
