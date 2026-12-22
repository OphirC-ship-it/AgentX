import Image from "next/image";

export function Footer() {
  return (
    <footer className="border-t border-[#1E293B] bg-[#0B1120]">
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-5 sm:flex-row sm:items-center sm:justify-between sm:px-5">
        <p className="text-sm text-[#b7c2d4]">Powered by McCann Digital</p>
        <div className="flex items-center gap-3">
          <Image
            src="/brand/mccann-digital-logo.png"
            alt="McCann Digital"
            width={333}
            height={144}
            className="h-6 w-auto"
          />
          <span className="text-xs text-[#f58220]">The Agent & The Caveman · הסוכן ואיש המערות</span>
        </div>
      </div>
    </footer>
  );
}
