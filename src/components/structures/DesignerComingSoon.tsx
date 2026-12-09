import Link from "next/link";

// What people without designer access see at /plans/structures

export default function DesignerComingSoon() {
  return (
    <div className="min-h-screen bg-[#fbfaf7] text-stone-900">
      <main className="mx-auto flex min-h-[80vh] max-w-xl flex-col justify-center px-5 py-16">
        <p className="text-sm font-semibold text-blue-700">Storage Network Plans</p>
        <h1 className="mt-2 text-3xl font-extrabold tracking-tight sm:text-4xl">The shed and coop designer is coming soon</h1>
        <p className="mt-4 text-lg text-stone-700">
          Design a shed or chicken coop in 3D, see every board it takes, and book a local installer to build it. Installers in the network are using it now.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <Link href="/plans" className="inline-flex min-h-11 items-center rounded-xl bg-blue-700 px-5 font-semibold text-white hover:bg-blue-800">
            See the plans available now
          </Link>
          <Link href="/login?redirect=/dashboard/designer" className="inline-flex min-h-11 items-center rounded-xl border border-stone-300 bg-white px-5 font-semibold text-stone-800 hover:bg-stone-50">
            Installers: add the designer
          </Link>
        </div>
      </main>
    </div>
  );
}
