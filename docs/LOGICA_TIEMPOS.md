# Lógica de cálculo del tiempo estimado de espera

## Modelo de cola

El servicio de urgencia se modela como una cola con prioridad estricta servida por B boxes activos en paralelo:

1. La prioridad la define la categoría TRIAGE: C1 > C2 > C3 > C4 > C5.
2. Dentro de una misma categoría, el orden es FIFO (primero en categorizarse, primero en ser llamado).
3. Un C1 pasa siempre de inmediato: al ingresar, todos los pacientes de las demás categorías lo tienen "delante" y sus tiempos estimados se recalculan y aumentan automáticamente.
4. Una reclasificación cambia la posición del paciente en la cola y dispara el recálculo global.

## Fórmula

Para un paciente P con N pacientes delante (todos los pacientes en espera de categorías de mayor prioridad, más los de su misma categoría categorizados antes):

```
espera_estimada(P) = floor(N / B) * T_prom + T_residual
```

Donde:

- **B** = boxes activos (`SELECT COUNT(*) FROM boxes WHERE activo = TRUE`, mínimo 1).
- **T_prom** = tiempo promedio de atención por paciente, configurable en `.env` como `AVG_ATTENTION_MINUTES` (por defecto 20 min). Se recomienda calibrarlo periódicamente con la métrica real del panel.
- **T_residual** = tiempo restante estimado de los pacientes actualmente en atención. Se aproxima como `T_prom / 2` si hay al menos un box ocupado (en promedio una atención en curso está a la mitad), y 0 si no hay nadie en atención.
- **C1** siempre retorna 0 minutos (Inmediato).

## Propiedades del modelo

- **Recalculo dinámico:** cada evento (ingreso, llamado, reclasificación, alta) dispara `emitirSala()`, que recalcula toda la cola y la publica por Socket.IO. La pantalla además fuerza un refresco HTTP cada 10 minutos como respaldo.
- **Consistencia con la prioridad clínica:** el tiempo mostrado a un C4 incorpora automáticamente a todos los C1–C3 en espera, por lo que "aumenta" de forma coherente cuando llegan casos más graves.
- **Tiempo por categoría (cuadro superior de la pantalla):** es la espera estimada del *próximo* paciente de esa categoría; si no hay nadie en espera de esa categoría, se estima como si un paciente llegara en ese instante.

## Limitaciones conocidas y mejoras futuras

- T_prom es un promedio global; una mejora natural es un T_prom por categoría, alimentado por la métrica `espera_promedio_min` del panel.
- El modelo no considera pausas de personal ni derivaciones a exámenes; para eso se puede introducir un estado intermedio `examenes`.
