const fold=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[-_]+/g,' ').replace(/\s+/g,' ').trim();
const portada=file=>new URL(`../assets/xgym/portadas/${file}`,import.meta.url).href;

const covers=Object.freeze([
  Object.freeze({id:'press-inclinado',name:'Press inclinado con mancuernas',terms:['press inclinado','incline press'],src:portada('portada-press-inclinado.webp')}),
  Object.freeze({id:'curl-biceps',name:'Curl de bíceps con mancuernas',terms:['curl de biceps','biceps curl','curl biceps','curl'],src:portada('portada-curl-biceps.webp')}),
  Object.freeze({id:'bird-dog',name:'Bird-dog',terms:['bird dog'],src:portada('portada-bird-dog.webp')}),
  Object.freeze({id:'sentadilla',name:'Sentadilla',terms:['sentadilla','squat'],src:portada('portada-sentadilla.webp')}),
  Object.freeze({id:'circulos-hombros',name:'Círculos de hombros',terms:['circulos de hombros','shoulder circles'],src:portada('portada-circulos-hombros.webp')}),
]);

export const portadaCovers=covers;

export function exerciseCover(...names){
  const folded=names.flat().filter(Boolean).map(fold);
  if(!folded.length)return null;
  for(const cover of covers){
    if(cover.terms.some(term=>folded.some(name=>name.includes(fold(term)))))return cover;
  }
  return null;
}

export function coverArtwork(...names){
  const cover=exerciseCover(...names);
  if(cover)return `<span class="exercise-cover" data-cover="${cover.id}" aria-hidden="true"><img src="${cover.src}" alt="" loading="lazy" decoding="async"></span>`;
  return '<span class="exercise-cover exercise-cover-fallback" aria-hidden="true"><i class="exercise-cover-icon"></i></span>';
}
