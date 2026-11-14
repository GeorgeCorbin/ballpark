import { PrismaClient } from '@prisma/client';
import { challengeDate } from '../lib/game/rules';
const db=new PrismaClient();
const earth='https://science.nasa.gov/earth/facts/',moon='https://science.nasa.gov/moon/facts/',sun='https://science.nasa.gov/sun/facts/',water='https://www.usgs.gov/special-topics/water-science-school/science/how-much-water-there-earth';
const approved=[
{text:'How many seconds does sunlight take to reach Earth?',category:'Space',unit:'seconds',target:'500',low:'490',high:'510',reference:'A minute contains 60 seconds.',explanation:'NASA gives a one-way light time of about 8.35 minutes: roughly 501 seconds. Earth’s orbit is not a perfect circle, so the travel time varies. We accept 490–510 seconds.',fact:'The sunlight you see started its journey more than eight minutes ago.',sources:[{url:earth,description:'NASA Earth Facts — one-way light time, 8.350022 minutes; approximately eight minutes.'}]},
{text:'On average, how many kilometers separate Earth and the Moon?',category:'Geography',unit:'kilometers',target:'384400',reference:'Earth’s equatorial diameter is about 12,756 kilometers.',explanation:'NASA gives an average Earth–Moon distance of 384,400 kilometers. This is an average, not a constant: the Moon’s orbit is elliptical.',fact:'About 30 Earth diameters fit in that distance.',sources:[{url:moon,description:'NASA Moon Facts — average distance, 384,400 kilometers.'},{url:earth,description:'NASA Earth Facts — equatorial diameter, 12,756 kilometers.'}]},
{text:'Roughly how many cubic kilometers of water exist on, in, and above Earth?',category:'Nature',unit:'cubic kilometers',target:'1386000000',low:'1300000000',high:'1400000000',reference:'A cube 10 kilometers on each side holds 1,000 cubic kilometers.',explanation:'USGS estimates the volume of all Earth’s water at about 1.386 billion cubic kilometers, including oceans, groundwater, ice, and atmospheric water. It is an inventory estimate, so we accept 1.3–1.4 billion.',fact:'The oceans hold about 96.5% of Earth’s water.',sources:[{url:water,description:'USGS Water Science School — total water volume 1,386,000,000 km³ and oceans about 96.5%.'}]},
{text:'About how many kilometers wide is Earth at the equator?',category:'Science',unit:'kilometers',target:'12756',reference:'Earth’s average distance from the Sun is about 150 million kilometers.',explanation:'NASA lists Earth’s equatorial diameter as 12,756 kilometers. Earth bulges slightly at the equator, so its polar diameter is a little smaller.',fact:'Earth is the largest of the four terrestrial planets in our solar system.',sources:[{url:earth,description:'NASA Earth Facts — equatorial diameter 12,756 km; average Sun distance 150 million km; largest terrestrial planet.'}]},
{text:'Approximately how many years old is the Sun?',category:'History',unit:'years',target:'4500000000',low:'4400000000',high:'4700000000',reference:'A millennium is 1,000 years.',explanation:'NASA describes the Sun as a 4.5-billion-year-old yellow dwarf star. Stellar ages are estimates; we accept 4.4–4.7 billion years rather than imply an exact birthday.',fact:'The Sun is the only star in our solar system.',sources:[{url:sun,description:'NASA Sun Facts — age about 4.5 billion years; solar system’s only star.'}]}
];
const drafts=[
['Everyday Life','How many US gallons does a 50 m × 25 m × 2 m rectangular swimming pool hold?','US gallons'],
['Human Body','About how many times would a heart beating 70 times a minute beat in 80 years?','beats'],
['Food','Approximately how many grains of uncooked long-grain white rice make up one kilogram?','grains'],
['Everyday Life','How many golf balls could be randomly packed into the empty passenger compartment of a specified school bus?','golf balls'],
['Nature','According to current research, roughly how many ants are alive on Earth?','ants'],
['Technology','How many 15 cm × 7 cm phone rectangles cover a 100-yard × 160-foot football field, ignoring gaps?','phones'],
['Everyday Life','How many tennis balls could fit in an empty Boeing 737-800 cabin, allowing for random packing?','tennis balls'],
['Food','About how many pizzas are sold in the United States in a typical year?','pizzas'],
['Everyday Life','How many 0.1 mm-thick sheets make a stack one international mile high, ignoring compression?','sheets'],
['Nature','How many liters of water does a mature African elephant typically drink in a day?','liters'],
['Sports','How many dimples are on a specified model of regulation golf ball?','dimples'],
['Space','How many Earth diameters fit across Jupiter’s equator?','Earth diameters'],
['Human Body','About how many liters of blood are in a typical 70 kg adult?','liters'],
['Technology','How many bytes are in one terabyte, using the decimal SI definition?','bytes'],
['Geography','Approximately how many kilometers long is Earth’s equator?','kilometers'],
['Food','Approximately how many coffee beans make up one kilogram of roasted arabica beans?','beans'],
['Nature','About how many meters can a coast redwood grow tall?','meters'],
['History','How many seconds are in 100 years of 365.25 days each?','seconds'],
['Science','How many hydrogen atoms fit across a millimeter using a specified atomic diameter?','atoms'],
['Sports','How many liters of air fit in a regulation basketball, approximating it as a sphere?','liters'],
['Everyday Life','How many standard 2×4 LEGO bricks stacked vertically would reach 1 meter?','bricks'],
['Nature','Approximately how many flowers must bees visit to make one kilogram of honey?','flower visits'],
['Human Body','How many breaths does a resting adult take in a day at 14 breaths per minute?','breaths'],
['Geography','How many square kilometers is the surface area of the Pacific Ocean under a specified boundary convention?','square kilometers'],
['Technology','How many hours of uncompressed stereo CD-quality audio fit in one decimal terabyte?','hours']
];
async function main(){for(const [i,q] of approved.entries())await db.question.upsert({where:{id:`verified-${i+1}`},create:{id:`verified-${i+1}`,...q,status:'approved',eligible:true,verifiedAt:new Date('2026-11-13T00:00:00Z'),difficulty:'medium'},update:{}});for(const [i,[category,text,unit]] of drafts.entries())await db.question.upsert({where:{id:`candidate-${i+1}`},create:{id:`candidate-${i+1}`,text,category,unit,target:'1',reference:'Draft: reference must be researched and reviewed.',explanation:'UNVERIFIED DRAFT. Target 1 is a non-publishable schema placeholder. Research the definition, target, uncertainty, sources, and reference before approval.',sources:[],status:'draft',eligible:false},update:{}});const date=challengeDate();if(await db.challenge.count()===0){const last=await db.challenge.aggregate({_max:{number:true}});await db.challenge.create({data:{date,number:(last._max.number??0)+1,slots:{create:approved.map((_,position)=>({position,questionId:`verified-${position+1}`}))}}});}console.log('Seeded 5 source-checked questions, 25 unpublished candidates, with an initial challenge only on a fresh database. Future dates require editorial scheduling.');}
main().finally(()=>db.$disconnect());
