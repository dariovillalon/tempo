// saque-real.js — El saque en video real con el cuerpo marcado: uno bien hecho, uno con errores y los dos a la par.
// Nombres de fase, correcciones y fuentes salen de saque.js; acá va solo lo que se ve en estos videos.
// `measure` = el ángulo que se muestra al pausar; `hot` = lo que se pinta de rojo en el que tiene el error.

const LEFT = ['shL', 'elL', 'wrL'], RIGHT = ['shR', 'elR', 'wrR'];

export const saqueReal = {
  data: 'media/tennis/saque.json',
  clips: { bien: 'media/tennis/saque-bien.mp4', error: 'media/tennis/saque-error.mp4', comparar: 'media/tennis/saque-comparar.mp4' },
  start: 2, // fase con la que abre
  credit: [
    { what: 'Saque bien hecho', name: 'Mixkit', url: 'https://mixkit.co/free-stock-video/tennis-players-at-an-outdoor-court-869/' },
    { what: 'Con errores', name: 'utaem2022, en Mixkit', url: 'https://mixkit.co/free-stock-video/tennis-player-bounces-tennis-ball-before-serving-45496/' },
  ],
  phases: [
    {
      id: 'base',
      good: ['De costado a la red, con los pies separados al ancho de los hombros.'],
    },
    {
      id: 'lanza',
      good: ['El brazo sube estirado, desde el hombro y sin muñeca.', 'Soltá la pelota a la altura de los ojos y seguí subiendo la mano.'],
      error: 'Lanza con el codo doblado', why: 'El brazo tendría que subir recto, como si levantara la pelota.',
      hot: LEFT, measure: { label: 'Codo al soltarla', joint: LEFT },
    },
    {
      id: 'trofeo',
      good: ['Con la pelota arriba de todo, la raqueta también está arriba.', 'La mano que lanzó sigue en alto.', 'Rodillas flexionadas: de ahí sale el empuje.'],
      error: 'La mano que lanzó queda a media altura', why: 'Después de soltar la pelota, tendría que seguir subiendo.',
      hot: LEFT, measure: { label: 'Brazo sobre la horizontal', rise: ['shL', 'wrL'] },
    },
    {
      id: 'caida',
      good: ['Las piernas empujan hacia arriba y la raqueta cae detrás de la espalda.', 'El brazo va suelto, como un látigo.'],
    },
    {
      id: 'impacto',
      good: ['Pegale lo más alto posible, con el brazo bien estirado.', 'El empuje de las piernas te despega del piso: no hace falta forzar el salto.'],
      error: 'Le pega con el codo doblado', why: 'La toca más abajo de lo que llega.',
      hot: RIGHT, measure: { label: 'Codo', joint: RIGHT, goodAt: [84, 85, 86] },
      note: 'En el saque bien hecho, la mano sale del cuadro justo al pegarle: ese ángulo es de apenas después.',
    },
    {
      id: 'final',
      good: ['El peso te lleva adentro de la cancha.', 'La raqueta cruza por delante y termina del lado izquierdo.'],
      off: 'En esta parte no copies al del saque bien hecho: deja la raqueta del lado derecho y casi no entra a la cancha. Miralo en Figura.',
    },
  ],
};
