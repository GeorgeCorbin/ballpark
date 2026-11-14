export default function robots(){return {rules:{userAgent:'*',allow:'/',disallow:['/admin','/api/','/stats']},sitemap:(process.env.APP_URL??'http://localhost:3000')+'/sitemap.xml'};}
