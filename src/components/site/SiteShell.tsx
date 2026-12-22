import type { ReactNode } from "react";
import { Chakra_Petch, Geist, Geist_Mono } from "next/font/google";
import { getMessages, getTimeZone } from "next-intl/server";
import { AppFrame } from "@/components/AppFrame";
import { BootScript } from "@/components/site/BootScript";
import { ClickTracker } from "@/components/site/ClickTracker";
import { DeferredAnalytics } from "@/components/site/DeferredAnalytics";
import { OutboundClickTracker } from "@/components/site/OutboundClickTracker";
import { PageViewTracker } from "@/components/site/PageViewTracker";
import { BrowseSelectionProvider } from "@/components/BrowseSelection";
import { CollectionProvider } from "@/components/CollectionProvider";
import { ServiceWorkerRegister } from "@/components/OfflineSupport";
import { PreferencesProvider } from "@/components/PreferencesProvider";
import { WishlistProvider } from "@/components/WishlistProvider";
import { REVEAL_BOOT_SCRIPT } from "@/components/public-site/reveal-boot";
import { BOOT_REQUESTS_SCRIPT } from "@/lib/boot-requests";
import { CLIENT_BLOCKS, pickBlocks } from "@/i18n/client-messages";
import { IntlClientProvider } from "@/i18n/IntlClientProvider";
import { PREFERENCES_STORAGE_KEY, THEME_CHROME_COLORS } from "@/lib/preferences";
import { intlWarmupScript } from "@/lib/intl-warmup";
import { intlLocale, type Locale } from "@/i18n/config";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const chakraPetch = Chakra_Petch({
  variable: "--font-chakra-petch",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const fontVariables = `${geistSans.variable} ${geistMono.variable} ${chakraPetch.variable}`;

const themeBootScript = `(function(){var theme="dark";try{var raw=localStorage.getItem(${JSON.stringify(PREFERENCES_STORAGE_KEY)});if(raw){var parsed=JSON.parse(raw);if(parsed&&parsed.theme==="light")theme="light";}}catch(e){}var root=document.documentElement;root.setAttribute("data-theme",theme);root.style.colorScheme=theme;try{var colors=${JSON.stringify(THEME_CHROME_COLORS)};var metas=document.querySelectorAll('meta[name="theme-color"]');for(var i=0;i<metas.length;i++)metas[i].parentNode.removeChild(metas[i]);var meta=document.createElement("meta");meta.setAttribute("name","theme-color");meta.setAttribute("content",colors[theme]);document.head.appendChild(meta);}catch(e){}})();`;

/** Document HTML de toutes les pages, dans la langue de l'URL (/fr, /en, /de…). */
export async function SiteShell({ lang, preload, children }: { lang: Locale; preload: ReactNode; children: ReactNode }) {
  const messages = pickBlocks((await getMessages()), CLIENT_BLOCKS);
  return (
    <html lang={lang} className={`${fontVariables} h-dvh overflow-hidden antialiased`} data-theme="dark" suppressHydrationWarning>
      {/* Mise en page racine (App Router) : <head> est attendu ici, la règle vise le routeur Pages. */}
      {/* eslint-disable-next-line @next/next/no-head-element */}
      <head>
        <BootScript html={BOOT_REQUESTS_SCRIPT + themeBootScript + REVEAL_BOOT_SCRIPT + intlWarmupScript(intlLocale(lang))} />
      </head>
      <body className="h-dvh overflow-clip">
        <IntlClientProvider locale={lang} messages={messages} timeZone={await getTimeZone()}>
          <PreferencesProvider>
            <CollectionProvider>
              <WishlistProvider>
                <BrowseSelectionProvider>
                  <AppFrame>{children}</AppFrame>
                </BrowseSelectionProvider>
              </WishlistProvider>
            </CollectionProvider>
          </PreferencesProvider>
          <ServiceWorkerRegister />
          <PageViewTracker />
          <ClickTracker />
          <OutboundClickTracker />
        </IntlClientProvider>
        <DeferredAnalytics />
        {/* Préchargements propres à la page (route parallèle @preload, hors de RequireUser) : des appels à
            preload(), que React place dans le <head>. Jamais rendue dans le <head> lui-même : ses composants de
            routage peuvent s'y suspendre pendant l'hydratation, et React reprenait alors le <body> avec un
            curseur resté dans le <head> (erreur #418 quand les fichiers JS arrivent dans le désordre). */}
        {preload}
      </body>
    </html>
  );
}
