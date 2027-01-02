// saque-error.js — Un saque real con errores: el clip, sus puntos y qué se ve mal en cada fase.
// Solo están las fases donde el error se nota; `hot` = la parte del cuerpo que se marca en rojo.

export const saqueError = {
  video: 'media/tennis/saque-error.mp4',
  points: 'media/tennis/saque-error.json',
  credit: { name: 'utaem2022, en Mixkit', url: 'https://mixkit.co/free-stock-video/tennis-player-bounces-tennis-ball-before-serving-45496/' },
  phases: {
    lanza: { error: 'Lanza con el codo doblado', why: 'El brazo tendría que subir recto, como si levantara la pelota.', hot: ['shL', 'elL', 'wrL'] },
    trofeo: { error: 'La mano que lanzó queda a media altura', why: 'Después de soltar la pelota, tendría que seguir subiendo.', hot: ['shL', 'elL', 'wrL'] },
    impacto: { error: 'Le pega con el codo doblado', why: 'La toca más abajo de lo que llega.', hot: ['shR', 'elR', 'wrR'] },
  },
};
