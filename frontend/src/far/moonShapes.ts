import { BoundingSphere, Cartesian3, ComponentDatatype, Geometry, GeometryAttribute, PrimitiveType } from 'cesium'

/**
 * Globes for moons too small to be round, as a radius for every latitude and longitude (planetocentric, east positive).
 *
 * Phobos: Mars Express HRSC terrain model (DLR, Willner et al. 2010, via USGS), averaged to every 4 degrees.
 * One byte per point, rows from 90 N to 90 S, each from 180 W eastwards.
 */
const PHOBOS_STEP = 4
const PHOBOS_COLUMNS = 360 / PHOBOS_STEP
const PHOBOS_ROWS = 180 / PHOBOS_STEP + 1
const PHOBOS_RANGE_KM = [8.0, 14.2]
const PHOBOS_RADII = 'RkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGTk5NTU1MTEtLS0pKSUlISEdHRkZFRUVERERDQ0NDQkJCQkFBQUFAQD8/Pz8+Pj4+Pj09PT09Pj4+Pj8/QEBBQUJDREVFRkdISUlKS0tMTE1NTU5OTk5OTk5OS0xMTU1OTk5NTUxLSklIR0dGRURDQ0JBQUBAQD8/Pz4+PT08PDs7Ojo6OTk5OTk5OTk5OTk5Ojo6Ozs7PDw9Pj9AQUNERUZISUpLTE1OTk9PTk5NTUxMS0tLR0lLTE5QUVJSUlJRUE9OTUtKSUdGRENCQUFAQD8+Pj08PDs7Ojo5OTk4ODg4ODg3Nzg4ODk5OTo7Ozw8PT0+Pj9AQUJDRUZHSEpLTU9QUFBPTkxKSEdGRUVGS0xNT1BRU1RWWFlZWFdVU1FPTkxKSUdGRURDQUA/Pj09PDw7Ozo5OTg4ODc3NzY2NjY2Nzg4OTo7Ozw9PT09Pj4/QUJDREVHSElKTE5QUlNUVFRSUU9NS0pKTkxLS0xNT1FUVllaWlhWVFJRT05MSklIRkVEQkE/Pj08PDw8PDs6OTk3NjU0NDMzMzM0Njc4OTk5Ojs8PT0+Pj5AQUJDRUZISUpLTE5PUFFTVFVWVldWVFJPTEpIR0dISk1QVFhcXVxZVlRST0xKSUhISEZFQ0JCQUA+PT09PT08Ozo4NjUzMS8vMDEzNTY3ODg5OTo7PD0/QEFBQkNERUdISktMTU5OTk9RUlJUVldXVVFPS0hGRERFR0tPVFleYWFfW1dRSkRAP0FER0hHRkVFRUVEQkFAQEBAPz48Ozo4NDAuMDM1Njg5OTk4Nzc4Ojs9P0BCQkNERUdJS0xNTk5OT1BRUlRWV1hWU1BNS0hGRERGSU1SV11jZ2dlYVpSSEA7Oz5CR0pLSkpKS0tKSUdFRERDQT8+PT09PDo5ODk6Ojs8PDk3NjY3Ojw+P0BCRUhKTExNTU5PT1BRUVJSU1VXWVlYVVFOTkxMSktNUVVaX2VqbW1qZV9YT0hDQkRITVBQTk5QUVJRUE9OTEtIQ0A+Pj4/QEA/Pj4+P0BAPzo3Nzc5Oz9BQkNGSkxPT1BPT09QUVNVVVVVV1lbXV1cWlVQU1VYWFlcYGNnam5wcXBtaWVgW1VTUVJUVVRUUlNWV1hYVlNTVFJNR0JAQEFDRERDQkFCQ0NDREJAPTs8P0JERUZJTlNXVVNTU1NUVlhZWVdXWV1fYGJiYl1WZWlqa2xvcnR0dXZ3dXNxbWllY2BcWFZXWFdWV1ldX2BbVE9OVFlVTklHRkdJS0tJSEdJSUdHRkZEQUBCREZISktPVVdWVlZXV1dYWlxdXl1dXmBiY2Zoamtoc3d5fH5/f39+fXx7end0cW5rZ11UT0xQV1pbXWBjZmZhV1BQV19fWVVSUVJSUlJRUlNSUE9NTExMS0lISUxPUVJUVFddXl5dXV1dYGJkZmdnZmZlZWdqbG9zeH2AgoSEgoGBgYB/fnx4c3BuZVRKRERMWGFmamtrbWtoZmFhZmloZWJgXl1cW1pbXF5dW1dVVVRRT1FSVFhcXlpWVVdfY2ZnZmVlaGpsb3FycW1qa2xtbnJ2fIKFiImIhoWGh4aFg4F8dnJxaVdIQkVRYm50dnRzdHRzdXZ3dnRybmxqaGVkZGNkZGVlZWNgX11fX2JfYGlqaWZhYmZoaWtvcG9ub3BydXh6eXRxcXJzdHd6g4uQlJWTkZGSkY+MiYeBenZ1cmRVUldjc3x+fnt7fH6AgoSFhIF8d3RzcG1rbG1ucHBxcHBsaWdnaWxvdnp5dnFwcHByc3N2eXl4dnV4fH+CgX57eXl6fYCDkJmfpKOgnp2en52YlZOKgX17e3hxbnV+hYaIhYKGio+Ul5qamJOLhIB+e3Z1d3d4en1/e3h1bmpucHJ4gIaEgH18e3h5e36AgXx+g4CBhYiNj4yIhISEiIyQn6qwsbGwrainq66qpaGWjIeEgoOGiYuNjY+Sj42Tm6KlrLKzsKeelpCLh4KAgYKChYeHfnyDf358eXqCiIyNi4iIh4KBgoeHh4aLjo2Oj5OXmpmWk5CPlJufsLu9v8XFvrazt7u6tK2jmZKMiYeKjY+Ul5mampyhoZ+hqLjFxb6xqqOclI2KiYqLjZCRio2PioiEfXyAiI2OjYyOj42LiIaHhY2Vl5iZmpyfoqOioJ6epKqvvcnP1NrX0MnDxcnIwLeupp6WkI6QkpSZnZ6gpKegk4yPk6rE0c7CurGpoZeTkY+PkZOVlpaRjo2JgH+BhoqLjY6PkZKQjIiIh4yan6CfoqSmqaqsra6usra+yNbh5ujm39vZ2NnUyr+3saujmZSWmJqcnZ+jqqWVhIGGjp6509nTxruxqp6XlZORkZaYmZiVkpGQioOHiIqHiouOkJGRkJCOjZGanp2foqWoqqqtsbW3ur3EzuDu8O3p4+Xs6OXd0MO+ubOqn5iZmpucnJ6jq5+KfX2CjJmx0+Ddz8C4saaem5eSkpibm5iVko+NjIiIhoOFhomLjY6SkpKUlJebmZSXn6Cip6iorrS4v8TI0uLv8+/q6fD17Obe0sfAu7OropyamJiYmZyip5eEeHp/iJew0OLe0sO7ta2npJyUk5iZmJeUjoqGhYKCf3x8f4SIioyPkJSZmpmakoyLk5idoaOjqK2xt8HLz9zl6+vq7/Pw6OHZ0MjAuK6lnZiVk5OTlJien5GBdnd9hZStyt7f1MW/uLGsp5+ZmpyamJaVj4mFgX9+enZ1eH+HiImLh4+YmpiVjYiGjJOUlJueoaaqrLPGxs/X3uXq7Ojq4djSy8G4sKWalI+LioqLjZCUlY2Ad3d+hZOrxtrd1MrEvLivqqakpqOdl5SSjYiFf3p4d2xtdH2Cg4aGgoSOlZOPi4aDhImJiI+VmJ2jp66/vcjP093o4tzk3tTKv7aupZqQioR+fX6BgoSIjIqDeXeBipu0y9ja08zHwby1sKysq6SYjouLh4OAe3Vzcmtwdnp+gISAfoGHkJCNiIWCgYF/gYeNkZacoqm0tsLGyNHd4d/d2M/DuK+mm5CGf3dycXJ0dnh7goiIfoCHk6bA09jV0cvGwb+6tbKvq6KViISEgn56dnJvbG1xcnR4fIB9gIeMjouMiYV/fnx7foSJjZOZnqSss7y9v8XP2djW08vAtqugkoV8dm9qaGlpam1xeIOKiYuRnrDH09DPzsjFxMC9ubSwrKSYi4WDgHt2cW5raWlrbW9zdnl/hIqOjIiLjI1/e3p7f4WJjJWanaKrsbu+v8HFy83Ozce+taiaiXtxa2dkYmBeYGNocHuHjZKbprbDx8fHycXCwsG9t7SxrKackoiBfnlybGlmZGRlZ2ptbnF5goaJiouLjIZ+fHx+gYeNkZucn6OqsLm/v728vcHFxcK8tKeXgW9lYF9eXFhVVVleZm98iJKdqLS5u76/wsC+vr66tLGwraWckYd/enRtaWVhXVpcYGRmaW10fIGGiIiFhoSAfoCBhoyRmJ6hpairrrS6uba0trq+wcG8saSReWZbV1dXVVFNTU9TWmNteYSRnqitsLS2uLe4ubi2srCtqqOViIF6c2tnY19ZVVVXXGBgYGludHt/gYB9fX6DhISHi5CVnKOnq6urra2zsq6trrK2ury4rJ2KdGNYUVBRT0xJSEhKTlZha3WCj5mhpqqurq2vsK+xrailo5yNgXdxbGVhXVlTT05QU1dcX2VqbXR2endzc3V7goWJkJOVnqaqrq6traywrKmnp6qusa+upJWDcmRYUk9OS0dEQkJDRktSXGZwe4ePlJicnZ6goqSoopuVkIh/dWxoZWBbVU9KSUdISk1TWV9kZ2tvbm5sbXF5goSJkJSXnaetsK+vrKusqqeko6SkpaWglol6cGZcVE9LSERBPjw9PkFES1NbZW51eX2ChoeJjJGWlY+Ign12bGRhXldQSURBPzw8P0NJT1VbX2NnZmNjZ2x2gISHjZSYnaarq6qso6Gfnp2enZqZl5aQh310a2RcVExHREA9Ojg3Nzc5PEFHT1ZaXmJna25xdnl8fX55dHBpYl1XT0hDPTc0MzAvMDY9REpPUlZaXFxdYWlye4CEio+Sl56jpaKimJSRkZORkZGOi4eBenBpY15YT0lGQj87ODU0MjEyNDg7PkBESEtOU1ZYXF9hY2VkYFtXUUtGQDozLywpJiYkJisyOj5BRkxQUlVYX2Vscnl+houNkJacnpuZiYaEhISDhYWCfndtZmBaVlNQS0hDPz05NTQyMC8uLi4uLS4vMTQ3Oz9DRkhKTE1MS0hDPzs2Mi0oJSUjISAeICMnLDE1O0FHS1BUWmBlanJ4foOIjI6PkI6MeXZ1dXV2d3Zya2VfWVNOTEpIRkM+OTc2NDIwLy0qKSckIiEhISMlKCstMDI0Njg4NzUyLy0qKCQgHx4dHBwcHR8hJCgrMTc+RElOVFpgZmxzeH1/gIGAf3x7a2poaGhnZWJdWFRQTUpHRkRDQT48Ojc0MS8tLCooJSEeGxkYFxgZGhscHiAiJCYnJyYkIyEfHRsZGBcXFxcYGRocHyMnLDE4PkRITVJYX2Roa2xsa2tsa2prWVlXWFhXV1ZSTklFQkA/Pj07Ojk4NzYzLywqJyUiIB0ZFhQSERERERERExUXGBkaGhkYFxYVFRQUExISEhMUFRcZHCAkKC0yODxAQ0ZIS0tLS0xNTU5PUFFVQEA7Oz1BQ0VFQ0E/PTs5NzU0MjEvLSwqKCUkIiAdGhgVExEPDg0NDAwNDg8QERESEhEQEA8PDw8ODg4PDxARExUXGh0gIycqLTAxMTEyMjMzMzMzMzIyMzU8JCcoKSkqLC8yNDY2NjUzMS8tKyooJiMhIB8dGxkXFRMSEA8ODQwMCwsLCwsMDAwMCwsLCwsLCwsLCwsMDA4PERMVGBkbHB0eHx8gIB8fHh4dHR0cHBwcHB4hFRgaGxscHBweICIkJSUlJSQjIiEfHhwaGRgXFhQTEhEQDw4NDAsLCwoKCgkJCQgICAgICAgICQkJCQoLDA0OEBESExQVFRUVFRUWFhYVFRMSERAPDg4PDxITDAwNDQ4ODw8REhMVFhcXGBgYFxcXFhYVFRQUExISERAPDg4NDAwLCwoKCgkJCAgICAgICAgJCQkKCgsLDA0NDg8PDxAQEBAQDw8PDg4NDQ0MDAsLCwoKCgsLCQkJCQkKCgoLCwwMDQ0ODg4ODw8PDw4ODg4ODg0NDQ0NDQ0MDAwMDAwMDAwLCwsLCwsLCwsLCwsLCwwMDAwMDAwMDAwMDAwMDAwLCwsLCwsKCgoKCgoKCQkJCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsL'

type RadiusAt = (latitude: number, longitude: number) => number

/** Radius (km) of an ellipsoid with half-axes a (towards the planet), b (along the orbit) and c (polar). */
export function ellipsoidRadius([a, b, c]: [number, number, number]): RadiusAt {
  return (latitude, longitude) => {
    const across = Math.cos(latitude)
    return 1 / Math.hypot(across * Math.cos(longitude) / a, across * Math.sin(longitude) / b, Math.sin(latitude) / c)
  }
}

export function phobosRadius(): RadiusAt {
  const bytes = Uint8Array.from(atob(PHOBOS_RADII), (character) => character.charCodeAt(0))
  const [low, high] = PHOBOS_RANGE_KM
  const at = (row: number, column: number) => bytes[row * PHOBOS_COLUMNS + (column % PHOBOS_COLUMNS)]
  return (latitude, longitude) => {
    const y = Math.min(PHOBOS_ROWS - 1, Math.max(0, (90 - latitude * 180 / Math.PI) / PHOBOS_STEP))
    const x = (((longitude * 180 / Math.PI + 180) % 360) + 360) % 360 / PHOBOS_STEP
    const row = Math.min(PHOBOS_ROWS - 2, Math.floor(y))
    const column = Math.floor(x)
    const [v, u] = [y - row, x - column]
    const value = (at(row, column) * (1 - u) + at(row, column + 1) * u) * (1 - v)
      + (at(row + 1, column) * (1 - u) + at(row + 1, column + 1) * u) * v
    return low + (high - low) * value / 255
  }
}

/** A closed globe (metres) with smooth normals; its texture has longitude 0 in the middle, like Cesium's ellipsoids. */
export function shapeGeometry(radiusAt: RadiusAt, columns = 90, rows = 45) {
  const count = (columns + 1) * (rows + 1)
  const positions = new Float64Array(count * 3)
  const normals = new Float32Array(count * 3)
  const st = new Float32Array(count * 2)
  const indices = new Uint16Array(columns * rows * 6)
  const surface = (latitude: number, longitude: number) => {
    const radius = radiusAt(latitude, longitude) * 1000
    return new Cartesian3(radius * Math.cos(latitude) * Math.cos(longitude), radius * Math.cos(latitude) * Math.sin(longitude), radius * Math.sin(latitude))
  }
  const step = Math.PI / rows
  let farthest = 0
  for (let row = 0; row <= rows; row++) {
    const latitude = Math.PI * (row / rows - 0.5)
    for (let column = 0; column <= columns; column++) {
      const longitude = 2 * Math.PI * (column / columns - 0.5)
      const index = row * (columns + 1) + column
      const point = surface(latitude, longitude)
      farthest = Math.max(farthest, Cartesian3.magnitude(point))
      Cartesian3.pack(point, positions as unknown as number[], index * 3)
      // The slope between the neighbours on each side. At the poles, where east and west meet, the way out is the pole itself.
      let normal = new Cartesian3(0, 0, Math.sign(latitude))
      if (row > 0 && row < rows) {
        const east = Cartesian3.subtract(surface(latitude, longitude + step), surface(latitude, longitude - step), new Cartesian3())
        const north = Cartesian3.subtract(surface(latitude + step, longitude), surface(latitude - step, longitude), new Cartesian3())
        normal = Cartesian3.normalize(Cartesian3.cross(east, north, normal), normal)
      }
      Cartesian3.pack(normal, normals as unknown as number[], index * 3)
      st.set([column / columns, row / rows], index * 2)
      if (row < rows && column < columns) {
        const above = index + columns + 1
        indices.set([index, index + 1, above + 1, index, above + 1, above], (row * columns + column) * 6)
      }
    }
  }
  return new Geometry({
    attributes: {
      position: new GeometryAttribute({ componentDatatype: ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: positions }),
      normal: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: normals }),
      st: new GeometryAttribute({ componentDatatype: ComponentDatatype.FLOAT, componentsPerAttribute: 2, values: st }),
    } as unknown as ConstructorParameters<typeof Geometry>[0]['attributes'],
    indices,
    primitiveType: PrimitiveType.TRIANGLES,
    boundingSphere: new BoundingSphere(Cartesian3.ZERO, farthest),
  })
}
