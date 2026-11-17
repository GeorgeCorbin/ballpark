import type { Metadata } from 'next';
import Script from 'next/script';
import localFont from 'next/font/local';
const pencil=localFont({src:'../public/fonts/caveat-bold.ttf',variable:'--font-pencil',weight:'700',display:'swap'});
import './globals.css';
import './scorebook.css';
import './play.css';
import './suggestions.css';
import { SITE_URL } from '@/lib/site';
const url=SITE_URL();
export const metadata:Metadata={metadataBase:new URL(url),title:'Ballpark It — The daily estimation game',icons:{icon:'/icon.svg'},description:'Ballpark It is a free daily estimation game: five surprising questions, five educated guesses, up to 500 points. No account needed. How close can you get?',applicationName:'Ballpark It',keywords:['daily estimation game','Fermi estimation game','daily guessing game','free daily game','browser game'],openGraph:{title:'Ballpark It — How close can you get?',description:'Five impossible questions. Five educated guesses.',images:[{url:'/opengraph-image',width:1200,height:630,alt:'Ballpark It — Can you ballpark it?'}],siteName:'Ballpark It'}};
const gtm=process.env.NODE_ENV==='production'?(process.env.NEXT_PUBLIC_GTM_ID??'GTM-52ZG2KXK'):'';
export default function RootLayout({children}:{children:React.ReactNode}){const ga=process.env.NEXT_PUBLIC_GA_ID;const gtmOk=/^GTM-[A-Z0-9]+$/.test(gtm);return <html lang="en"><body className={pencil.variable}>{children}{gtmOk&&<Script id="gtm" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=window.gtag||gtag;gtag('js',new Date());dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});var s=document.createElement('script');s.async=true;s.src='https://www.googletagmanager.com/gtm.js?id=${gtm}';document.head.appendChild(s);`}</Script>}{gtmOk&&<noscript><iframe src={`https://www.googletagmanager.com/ns.html?id=${gtm}`} height="0" width="0" style={{display:'none',visibility:'hidden'}}/></noscript>}{!gtmOk&&ga&&/^G-[A-Z0-9]+$/.test(ga)&&<><Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive"/><Script id="ga" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}',{anonymize_ip:true});`}</Script></>}</body></html>}
