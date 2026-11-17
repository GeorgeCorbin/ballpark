import type { Metadata } from 'next';
import Script from 'next/script';
import localFont from 'next/font/local';
const pencil=localFont({src:'../public/fonts/caveat-bold.ttf',variable:'--font-pencil',weight:'700',display:'swap'});
import './globals.css';
import './scorebook.css';
import './play.css';
const url=process.env.APP_URL??'http://localhost:3000';
export const metadata:Metadata={metadataBase:new URL(url),title:'Ballpark It — The daily estimation game',icons:{icon:'/icon.svg'},description:'Ballpark It is a free daily estimation game: five surprising questions, five educated guesses, up to 500 points. No account needed. How close can you get?',applicationName:'Ballpark It',keywords:['daily estimation game','Fermi estimation game','daily guessing game','free daily game','browser game'],openGraph:{title:'Ballpark It — How close can you get?',description:'Five impossible questions. Five educated guesses.',images:[{url:'/opengraph-image',width:1200,height:630,alt:'Ballpark It — Can you ballpark it?'}],siteName:'Ballpark It'}};
export default function RootLayout({children}:{children:React.ReactNode}){const ga=process.env.NEXT_PUBLIC_GA_ID;return <html lang="en"><body className={pencil.variable}>{children}{ga&&/^G-[A-Z0-9]+$/.test(ga)&&<><Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive"/><Script id="ga" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}',{anonymize_ip:true});`}</Script></>}</body></html>}
