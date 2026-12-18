const moodOptions = [
  ['calma','En calma','#a9cbb9','Calma',[
    ['Tranquilidad','En serenidad','Sin prisa','En silencio'],
    ['Alivio','Con menos tensión','Con espacio','A salvo'],
    ['Conexión','En compañía','Con confianza','En equilibrio'],
  ]],
  ['alegria','Con alegría','#edc47b','Alegría',[
    ['Entusiasmo','Con ganas','Con ilusión','Con energía'],
    ['Satisfacción','Con orgullo','Con gratitud','A gusto'],
    ['Afecto','Con cariño','Con ternura','Con complicidad'],
  ]],
  ['sorpresa','Con sorpresa','#e9c5a1','Sorpresa',[
    ['Asombro','Con admiración','Con curiosidad','Con fascinación'],
    ['Desconcierto','Sin saber qué pensar','Con incertidumbre','Sin palabras'],
    ['Sobresalto','Con impresión','Fuera de lugar','Con el pulso acelerado'],
  ]],
  ['inquietud','Con inquietud','#e8a9b8','Inquietud',[
    ['Preocupación','Con dudas','Dándole vueltas','En alerta'],
    ['Miedo','Con inseguridad','Con temor','Con cautela'],
    ['Agobio','Con demasiadas cosas','Sin espacio','Con urgencia'],
  ]],
  ['ira','Con enfado','#dfa79d','Enfado',[
    ['Frustración','Con impotencia','Con impaciencia','Con bloqueo'],
    ['Irritación','Con fastidio','Con rabia','Con tensión'],
    ['Herida','Con resentimiento','Con celos','Con sensación de injusticia'],
  ]],
  ['rechazo','Con rechazo','#bdc8a9','Rechazo',[
    ['Desagrado','Con disgusto','Con aversión','A disgusto'],
    ['Distancia','Con desconfianza','Con recelo','Con ganas de apartarme'],
    ['Decepción','Con desencanto','Con desilusión','Con rechazo'],
  ]],
  ['desanimo','Con desánimo','#c4adde','Tristeza',[
    ['Pena','Con nostalgia','Con pérdida','Con melancolía'],
    ['Soledad','Sin compañía','Con distancia','Sin sentirme comprendida'],
    ['Desánimo','Sin motivación','Sin ilusión','Con apatía'],
  ]],
  ['cansancio','Con cansancio','#b9c9e6','Cansancio',[
    ['Agotamiento','Sin fuerzas','Con pesadez','Con sueño'],
    ['Saturación','Sin concentración','Sin margen','Con la cabeza llena'],
    ['Baja energía','Con lentitud','Con ganas de parar','Con ganas de descansar'],
  ]],
  ['mezcla','Una mezcla','#d7b6d0','Mezcla',[
    ['Ambivalencia','Entre dos emociones','Con sentimientos encontrados','Con cambios de ánimo'],
    ['Duda','Sin saber nombrarlo','Algo indefinido','En transición'],
    ['Neutralidad','Sin una emoción clara','En pausa','Simplemente aquí'],
  ]],
];
export const families=moodOptions.map(([id,label,color,title,branches])=>({id,label,color,title,branches}));
export const angleDelta=(from,to)=>((to-from+540)%360)-180;
export const indexForAngle=angle=>((Math.round(-angle/40)%9)+9)%9;
