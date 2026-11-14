import type { Metadata } from 'next';
import Script from 'next/script';
import localFont from 'next/font/local';
const pencil=localFont({src:'../public/fonts/caveat-bold.ttf',variable:'--font-pencil',weight:'700',display:'swap'});
import './globals.css';
import './scorebook.css';
import './play.css';
const url=process.env.APP_URL??'http://localhost:3000';
export const metadata:Metadata={metadataBase:new URL(url),title:'Ballpark — The daily estimation game',icons:{icon:'/icon.svg'},description:'Five impossible questions. Five educated guesses. A free daily Fermi estimation game. How close can you get?',alternates:{canonical:'/'},openGraph:{title:'Ballpark — How close can you get?',description:'Five impossible questions. Five educated guesses.',images:['/og.png']}};
export default function RootLayout({children}:{children:React.ReactNode}){const ga=process.env.NEXT_PUBLIC_GA_ID;return <html lang="en"><body className={pencil.variable}>{children}{ga&&/^G-[A-Z0-9]+$/.test(ga)&&<><Script src={`https://www.googletagmanager.com/gtag/js?id=${ga}`} strategy="afterInteractive"/><Script id="ga" strategy="afterInteractive">{`window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','${ga}',{anonymize_ip:true});`}</Script></>}</body></html>}
