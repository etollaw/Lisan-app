import type { PropsWithChildren } from "react";

import { Footer } from "./footer";

const isDevMode = process.env.LISAN_DEV_MODE === "1";

const MarketingLayout = async ({ children }: PropsWithChildren) => {
  // Dynamically import Header only when not in dev mode (it uses Clerk hooks)
  const Header = isDevMode
    ? () => null
    : (await import("./header")).Header;

  return (
    <div className="flex min-h-screen flex-col">
      <Header />

      <main className="flex flex-1 flex-col items-center justify-center">
        {children}
      </main>

      <Footer />
    </div>
  );
};

export default MarketingLayout;
