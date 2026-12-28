import { BoundingSphere, Cartesian3, ComponentDatatype, Geometry, GeometryAttribute, PrimitiveType } from 'cesium'

/**
 * Globes for moons too small to be round, as a radius for every latitude and longitude (planetocentric, east positive).
 *
 * Phobos: Mars Express HRSC terrain model (DLR, Willner et al. 2010, via USGS).
 * Deimos: shape model by Ernst et al. 2023 (https://doi.org/10.1186/s40623-023-01814-7, CC BY 4.0), as packaged by Celestia.
 * Both every 4 degrees, one byte per point spanning `range` (km), rows from 90 N to 90 S, each from 180 W eastwards.
 */
const STEP = 4
const COLUMNS = 360 / STEP
const ROWS = 180 / STEP + 1

type Shape = { range: [number, number]; radii: string }

const PHOBOS: Shape = {
  range: [8, 14.2],
  radii: 'RkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGTk5NTU1MTEtLS0pKSUlISEdHRkZFRUVERERDQ0NDQkJCQkFBQUFAQD8/Pz8+Pj4+Pj09PT09Pj4+Pj8/QEBBQUJDREVFRkdISUlKS0tMTE1NTU5OTk5OTk5OS0xMTU1OTk5NTUxLSklIR0dGRURDQ0JBQUBAQD8/Pz4+PT08PDs7Ojo6OTk5OTk5OTk5OTk5Ojo6Ozs7PDw9Pj9AQUNERUZISUpLTE1OTk9PTk5NTUxMS0tLR0lLTE5QUVJSUlJRUE9OTUtKSUdGRENCQUFAQD8+Pj08PDs7Ojo5OTk4ODg4ODg3Nzg4ODk5OTo7Ozw8PT0+Pj9AQUJDRUZHSEpLTU9QUFBPTkxKSEdGRUVGS0xNT1BRU1RWWFlZWFdVU1FPTkxKSUdGRURDQUA/Pj09PDw7Ozo5OTg4ODc3NzY2NjY2Nzg4OTo7Ozw9PT09Pj4/QUJDREVHSElKTE5QUlNUVFRSUU9NS0pKTkxLS0xNT1FUVllaWlhWVFJRT05MSklIRkVEQkE/Pj08PDw8PDs6OTk3NjU0NDMzMzM0Njc4OTk5Ojs8PT0+Pj5AQUJDRUZISUpLTE5PUFFTVFVWVldWVFJPTEpIR0dISk1QVFhcXVxZVlRST0xKSUhISEZFQ0JCQUA+PT09PT08Ozo4NjUzMS8vMDEzNTY3ODg5OTo7PD0/QEFBQkNERUdISktMTU5OTk9RUlJUVldXVVFPS0hGRERFR0tPVFleYWFfW1dRSkRAP0FER0hHRkVFRUVEQkFAQEBAPz48Ozo4NDAuMDM1Njg5OTk4Nzc4Ojs9P0BCQkNERUdJS0xNTk5OT1BRUlRWV1hWU1BNS0hGRERGSU1SV11jZ2dlYVpSSEA7Oz5CR0pLSkpKS0tKSUdFRERDQT8+PT09PDo5ODk6Ojs8PDk3NjY3Ojw+P0BCRUhKTExNTU5PT1BRUVJSU1VXWVlYVVFOTkxMSktNUVVaX2VqbW1qZV9YT0hDQkRITVBQTk5QUVJRUE9OTEtIQ0A+Pj4/QEA/Pj4+P0BAPzo3Nzc5Oz9BQkNGSkxPT1BPT09QUVNVVVVVV1lbXV1cWlVQU1VYWFlcYGNnam5wcXBtaWVgW1VTUVJUVVRUUlNWV1hYVlNTVFJNR0JAQEFDRERDQkFCQ0NDREJAPTs8P0JERUZJTlNXVVNTU1NUVlhZWVdXWV1fYGJiYl1WZWlqa2xvcnR0dXZ3dXNxbWllY2BcWFZXWFdWV1ldX2BbVE9OVFlVTklHRkdJS0tJSEdJSUdHRkZEQUBCREZISktPVVdWVlZXV1dYWlxdXl1dXmBiY2Zoamtoc3d5fH5/f39+fXx7end0cW5rZ11UT0xQV1pbXWBjZmZhV1BQV19fWVVSUVJSUlJRUlNSUE9NTExMS0lISUxPUVJUVFddXl5dXV1dYGJkZmdnZmZlZWdqbG9zeH2AgoSEgoGBgYB/fnx4c3BuZVRKRERMWGFmamtrbWtoZmFhZmloZWJgXl1cW1pbXF5dW1dVVVRRT1FSVFhcXlpWVVdfY2ZnZmVlaGpsb3FycW1qa2xtbnJ2fIKFiImIhoWGh4aFg4F8dnJxaVdIQkVRYm50dnRzdHRzdXZ3dnRybmxqaGVkZGNkZGVlZWNgX11fX2JfYGlqaWZhYmZoaWtvcG9ub3BydXh6eXRxcXJzdHd6g4uQlJWTkZGSkY+MiYeBenZ1cmRVUldjc3x+fnt7fH6AgoSFhIF8d3RzcG1rbG1ucHBxcHBsaWdnaWxvdnp5dnFwcHByc3N2eXl4dnV4fH+CgX57eXl6fYCDkJmfpKOgnp2en52YlZOKgX17e3hxbnV+hYaIhYKGio+Ul5qamJOLhIB+e3Z1d3d4en1/e3h1bmpucHJ4gIaEgH18e3h5e36AgXx+g4CBhYiNj4yIhISEiIyQn6qwsbGwrainq66qpaGWjIeEgoOGiYuNjY+Sj42Tm6KlrLKzsKeelpCLh4KAgYKChYeHfnyDf358eXqCiIyNi4iIh4KBgoeHh4aLjo2Oj5OXmpmWk5CPlJufsLu9v8XFvrazt7u6tK2jmZKMiYeKjY+Ul5mampyhoZ+hqLjFxb6xqqOclI2KiYqLjZCRio2PioiEfXyAiI2OjYyOj42LiIaHhY2Vl5iZmpyfoqOioJ6epKqvvcnP1NrX0MnDxcnIwLeupp6WkI6QkpSZnZ6gpKegk4yPk6rE0c7CurGpoZeTkY+PkZOVlpaRjo2JgH+BhoqLjY6PkZKQjIiIh4yan6CfoqSmqaqsra6usra+yNbh5ujm39vZ2NnUyr+3saujmZSWmJqcnZ+jqqWVhIGGjp6509nTxruxqp6XlZORkZaYmZiVkpGQioOHiIqHiouOkJGRkJCOjZGanp2foqWoqqqtsbW3ur3EzuDu8O3p4+Xs6OXd0MO+ubOqn5iZmpucnJ6jq5+KfX2CjJmx0+Ddz8C4saaem5eSkpibm5iVko+NjIiIhoOFhomLjY6SkpKUlJebmZSXn6Cip6iorrS4v8TI0uLv8+/q6fD17Obe0sfAu7OropyamJiYmZyip5eEeHp/iJew0OLe0sO7ta2npJyUk5iZmJeUjoqGhYKCf3x8f4SIioyPkJSZmpmakoyLk5idoaOjqK2xt8HLz9zl6+vq7/Pw6OHZ0MjAuK6lnZiVk5OTlJien5GBdnd9hZStyt7f1MW/uLGsp5+ZmpyamJaVj4mFgX9+enZ1eH+HiImLh4+YmpiVjYiGjJOUlJueoaaqrLPGxs/X3uXq7Ojq4djSy8G4sKWalI+LioqLjZCUlY2Ad3d+hZOrxtrd1MrEvLivqqakpqOdl5SSjYiFf3p4d2xtdH2Cg4aGgoSOlZOPi4aDhImJiI+VmJ2jp66/vcjP093o4tzk3tTKv7aupZqQioR+fX6BgoSIjIqDeXeBipu0y9ja08zHwby1sKysq6SYjouLh4OAe3Vzcmtwdnp+gISAfoGHkJCNiIWCgYF/gYeNkZacoqm0tsLGyNHd4d/d2M/DuK+mm5CGf3dycXJ0dnh7goiIfoCHk6bA09jV0cvGwb+6tbKvq6KViISEgn56dnJvbG1xcnR4fIB9gIeMjouMiYV/fnx7foSJjZOZnqSss7y9v8XP2djW08vAtqugkoV8dm9qaGlpam1xeIOKiYuRnrDH09DPzsjFxMC9ubSwrKSYi4WDgHt2cW5raWlrbW9zdnl/hIqOjIiLjI1/e3p7f4WJjJWanaKrsbu+v8HFy83Ozce+taiaiXtxa2dkYmBeYGNocHuHjZKbprbDx8fHycXCwsG9t7SxrKackoiBfnlybGlmZGRlZ2ptbnF5goaJiouLjIZ+fHx+gYeNkZucn6OqsLm/v728vcHFxcK8tKeXgW9lYF9eXFhVVVleZm98iJKdqLS5u76/wsC+vr66tLGwraWckYd/enRtaWVhXVpcYGRmaW10fIGGiIiFhoSAfoCBhoyRmJ6hpairrrS6uba0trq+wcG8saSReWZbV1dXVVFNTU9TWmNteYSRnqitsLS2uLe4ubi2srCtqqOViIF6c2tnY19ZVVVXXGBgYGludHt/gYB9fX6DhISHi5CVnKOnq6urra2zsq6trrK2ury4rJ2KdGNYUVBRT0xJSEhKTlZha3WCj5mhpqqurq2vsK+xrailo5yNgXdxbGVhXVlTT05QU1dcX2VqbXR2endzc3V7goWJkJOVnqaqrq6traywrKmnp6qusa+upJWDcmRYUk9OS0dEQkJDRktSXGZwe4ePlJicnZ6goqSoopuVkIh/dWxoZWBbVU9KSUdISk1TWV9kZ2tvbm5sbXF5goSJkJSXnaetsK+vrKusqqeko6SkpaWglol6cGZcVE9LSERBPjw9PkFES1NbZW51eX2ChoeJjJGWlY+Ign12bGRhXldQSURBPzw8P0NJT1VbX2NnZmNjZ2x2gISHjZSYnaarq6qso6Gfnp2enZqZl5aQh310a2RcVExHREA9Ojg3Nzc5PEFHT1ZaXmJna25xdnl8fX55dHBpYl1XT0hDPTc0MzAvMDY9REpPUlZaXFxdYWlye4CEio+Sl56jpaKimJSRkZORkZGOi4eBenBpY15YT0lGQj87ODU0MjEyNDg7PkBESEtOU1ZYXF9hY2VkYFtXUUtGQDozLywpJiYkJisyOj5BRkxQUlVYX2Vscnl+houNkJacnpuZiYaEhISDhYWCfndtZmBaVlNQS0hDPz05NTQyMC8uLi4uLS4vMTQ3Oz9DRkhKTE1MS0hDPzs2Mi0oJSUjISAeICMnLDE1O0FHS1BUWmBlanJ4foOIjI6PkI6MeXZ1dXV2d3Zya2VfWVNOTEpIRkM+OTc2NDIwLy0qKSckIiEhISMlKCstMDI0Njg4NzUyLy0qKCQgHx4dHBwcHR8hJCgrMTc+RElOVFpgZmxzeH1/gIGAf3x7a2poaGhnZWJdWFRQTUpHRkRDQT48Ojc0MS8tLCooJSEeGxkYFxgZGhscHiAiJCYnJyYkIyEfHRsZGBcXFxcYGRocHyMnLDE4PkRITVJYX2Roa2xsa2tsa2prWVlXWFhXV1ZSTklFQkA/Pj07Ojk4NzYzLywqJyUiIB0ZFhQSERERERERExUXGBkaGhkYFxYVFRQUExISEhMUFRcZHCAkKC0yODxAQ0ZIS0tLS0xNTU5PUFFVQEA7Oz1BQ0VFQ0E/PTs5NzU0MjEvLSwqKCUkIiAdGhgVExEPDg0NDAwNDg8QERESEhEQEA8PDw8ODg4PDxARExUXGh0gIycqLTAxMTEyMjMzMzMzMzIyMzU8JCcoKSkqLC8yNDY2NjUzMS8tKyooJiMhIB8dGxkXFRMSEA8ODQwMCwsLCwsMDAwMCwsLCwsLCwsLCwsMDA4PERMVGBkbHB0eHx8gIB8fHh4dHR0cHBwcHB4hFRgaGxscHBweICIkJSUlJSQjIiEfHhwaGRgXFhQTEhEQDw4NDAsLCwoKCgkJCQgICAgICAgICQkJCQoLDA0OEBESExQVFRUVFRUWFhYVFRMSERAPDg4PDxITDAwNDQ4ODw8REhMVFhcXGBgYFxcXFhYVFRQUExISERAPDg4NDAwLCwoKCgkJCAgICAgICAgJCQkKCgsLDA0NDg8PDxAQEBAQDw8PDg4NDQ0MDAsLCwoKCgsLCQkJCQkKCgoLCwwMDQ0ODg4ODw8PDw4ODg4ODg0NDQ0NDQ0MDAwMDAwMDAwLCwsLCwsLCwsLCwsLCwwMDAwMDAwMDAwMDAwMDAwLCwsLCwsKCgoKCgoKCQkJCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsLCwsL',
}
const DEIMOS: Shape = {
  range: [3.6, 9],
  radii: 'ZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZWVlZGRkZWVlZWVlZWVlZWZmZmZmZmZmZmZmZmZmZmZmZmZmZ2dnZ2ZmZmZmZmZmZmZmZmZmZmZlZWVlZWVlZWVkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGRkZGVlZWVmZmZmZmZmZ2dnZ2dnZ2dnZ2doaGhoaGhoaGhoaWlpaWlpaWlpaWloaGhoaGhnZ2dnZmZmZmVlZWVkZGRkY2NjY2NiYmJiYmJiYmJiYmNjY2NjZGRkZWZmZmdnZ2doaGhoaGhoaGhoaGhoaGhpaWlpaWpqampra2trbGxsbGxsbGxsa2tra2pqaWlpaGhoZ2dmZmVlZGRjY2NiYmJhYWFhYWFhYWFhYmJiYmNjZGRlZ2doaGlpaWlpaWlpaWhoaGhoaGlpaWpqamtra2xsbG1tbm5ub29wcHBwcHBwcG9vbm5tbWxsa2pqaWhoZ2ZlZWRjY2JiYmFhYWFhYWFhYWFhYWJiY2NkZWVmaWpra2xsbGxra2pqaWlpaWlpaWlqamtra2xsbW1ub29wcXFyc3N0dXV1dnZ2dXV0c3JycXBvbm1sa2ppaGdmZWRkY2JiYWFhYWFhYWFhYWJiYmNjZGVlZmdobW5vb29vb29ubWxra2pqaWlpampra2tsbG1ubm9wcXFyc3R1dnd4eXp7e3x8fHt6eXh2dXRycW9ubGtqaGdmZmVkY2NiYmFhYWFiYmJiY2NjZGRlZmdoaWpscXN0dXV0dHNxcG9ubWxsa2tra2tsbW1ubm9vcHBxcnN0dXZ3eHl7fH5/gIGBgoGBf357eXd1c3FvbWtpaGdmZWVkY2NiYWFhYWJjY2RkZWVlZmZnaGlqbG5wdnh6e3t6eXh2dXNycXBvbm5ubm5ubm5vb3BwcHFxcnNzdHV3eHp8foCCg4WGh4eHhYOAfXp3dXJvbWpoZ2ZlZGRjYmFhYGBhYWJjZGVmZ2hoaWlqa2xtb3F0en2AgYKBgH99e3l3dnRzcnFxcXBwcHBxcXFxcXFxcXJyc3R2eHp8foGDhoiKjIyMi4iFgX56d3RxbWpoZmRjYmJhYF9fX19gYWNkZmdpamtsbG1tbm9wcnV4f4KFiImJiIaEgoB+fHp5d3Z1dXRzc3JycXFxcHBwcHFxcnR1d3p8f4KFiIuOkJGRj42JhYF9eXVxbmpnZWNhYF9dXVxcXV5fYWNlZ2lrbW5wcXJyc3R1d3l8hIiMj5GRkI6LiYeFg4F/fnx7eXh3dnV0c3JycXBwcHFyc3V2eXt+gYSIi46RlJWVk5CMh4J+enVwbGhkYmBeXVtaWVlaW11eYWNmaGtucHJ0dXZ3eHl6fH6Bi4+UmJqamJWSkI6MiomHhYOBfnx7eXd2dHJxcHBwcXFzdHd5fH6BhIiMj5OWmJqZl5ONiIJ8d3JtaGRgXVtaWVdWVlZXWVtdYGNnam5xdHZ4ent8fX5/gYSHkpedoaOioJyZlpSTkZCOjImGhIF+fHt4dnNxcHBxcXJ0dnl8f4KGiY2RlJianJ2cmZSNhn94c25qZWBcWVZVVFNSUlNUVlhcYGRpbnJ1eHt+gIGBgoOEh4qNmqClqauppqKfnJqZmJaVk5CMiYaDgH58eXVzcnFxcnN1d3t+goaKj5OWmZyeoJ+dmZOLgnt0b2xoZF9aVlNRUE9PT09QU1ZaX2VrcXZ6foGEhoeIiImKjZCVoqitsLGvq6ikoqCfnp2bmZaSj4uHhIF/fHl2dHNzc3R2eX2ChouQlZmcnqCioqGdmJCIf3dxbGlnY15YVFFPTk1MTExOUFRZX2Vsc3l+g4eKjI6Pj5CRlJecqrC0trazsK2rqaempaSioJyZlZGNiYWBfnt5dnV1dnd6fYGGi5CWm56goqKkpKKdlo6FfHVuamdkYFtWUk9OTEtKSUpMT1NYXmVtdHyCh4uPkZOUlZaYm5+ksri7vLq3tLKxsK+trKupp6SgnJeSjYmFgX57enl4eXt+goaLkZecoaSmpqenp6SelYyDe3NtaGRhXVhUUU5MS0lISElLTlJXXmZudn6Fio+TlZiZm52foqesu8DCwb+7ube2trSzsbCurKqmop2Yk42JhYKAfn19foCDh4ySl52jp6qrrK2sqqWelo2Ee3NsZmJeWlZST01LSklISEhKTVJXXmZud3+GjJGVmZyeoaOnqq+1xMnKx8PAvbu6uLe0srCurqyqp6OemJOOioiFhIODhIaKjpSZn6Wpra+xsrGuqqWfl4+GfXVtZmFeWlZSTkxLSklISElKTlJYX2Zudn6GjJKXm5+jp6uvs7i+ztLRzcjEwb67ubWyr62srKysq6ejnpqVkY6Mi4qKi46SlpyhpquvsrO0tLKvqqWfmJGJgHhvaGNeWlZSTkxLSkpKSUlLTlJYXmVtdXyEipGXnKGmrLG3vMLJ2NrY083Hwr+7t7Kuq6mpqautrKqopKCcmJWTkpGRk5aan6Ooq66ws7S1tLKuqqWfmZOMhHtzbGZhXFdTT01MS0tKSkpLTlJXXGNqcnmBh46Um6Gor7a9xMzT4eLe19DJw765tK+rqKamp6mrrKyrqaainpuZmJeYmp2go6aprK2trrCysq+sqKSfmpSOh4B4cWplX1pVUU5NTEtLSktMTlFUWV9mbXR8g4qRmKCosbvEzdXc6uji2tHIwry2sa2opaOjpKWnqaqqqaekoZ+dnJucnZ6goqSlp6mpqqutrauopaKfmpWPioR9dnBpY1xXUk9MSkpKSktMTU9RVVpgZm51fYWNlp+qtL/K1d/m8Ozk2tDHwLm0r6qmoqCfoKGjpKWmpaSjoZ+dm5qam5ydnp+goaKjpKWnqKelop+cmZWQi4aAenNtZV5YU09LSUhJSktLS0xNT1NYXmZud4CKlJ+rt8PQ3Obu8+7k2c7Fvbexq6ainpybm5udnp6foJ+fnpyamJaWl5eXmJmam5ycnp+ho6Oin52amJSQjIeBe3RtZl5XUk5LSUhISElISEdHSEtPVV1mcHyHk6CsucbT4Ovy8+zi18zCurOsp6GdmZeVlZaXmJiZmZqZmZeVk5KRkZGRkZKUlZaXmJqdn5+enZuYlpOQjIeCfHVtZF1WUU1LSUhHRkVEQkFAQEJFSlJdaXeFk6GuvMnW4+708One08i+tq6noZuXlJKRkZGSkpKSk5OTk5GQjoyLi4qKi4yOjo2PkpaZm5ycmpmXlZOPjIiDfXZtZV1XUk5MSUdFQ0E+PDo4ODk7QEdSYHCAkaGwvszZ5e7z6uLYzcO5sKigmpWRj42NjI2NjY2MjY2NjIuKiIeGhYSEhYaHiYqMjpKVmJmZmZiXlZKPjImFgHhwaGFaVVBMSUZDPzw5NTIwLy8xNTxGU2R3ip2uvcvY4+vt29TMw7qxqKCZlI+MiomIiIiIiIeHhoaGhYSDgoKBgH9/f3+AgoWIjI+SlZeYmJiXlZOQjouHgnx0bGVfWFJMSEM/OzczLywpJycoKy83QlFkeY+jtMPP2N7ev7y2sKqjnJaRjYmHhoSEhIODg4KBgYCAf39+fXx7enp6enp6e3+DiIyQk5aYmZmYl5WTkI6Khn94cGliWlJLRUA7NzIuKSUiIB8gISQpMDpJW3CGmam0vcHCmJiXlJGNioeFg4GBgH9/fn5+fXx8e3t6eXl4d3Z1dXV1dnZ2d3p/hYmNkZWXmZmamZiWlJKPioJ6cmphWVFJQjw3Mi4pJCAdGhkZGRseIykyPkxcbHqFjZOXcnR0dHR0c3Nzc3R2d3h5eXl4eHd2dXR0c3NycXFwcHFycnN0dXl9goaKj5OWmJmZmZmZmJaSjIR7cWheVU1FPzkzLikkHxsYFhQTFBUXGh4kLDVASlRcZGpvU1VXWFlaW11eYGNmam5wcnJzc3JycXBvb25tbWxsbG1ub3FzdXh7f4OHjJCUl5mampqamZaSi4J4bWNaUUlBOzUwKyUgHBgUEhAPDxARFBcbICYtNDtBR0xQPT9BQ0RGSEpMT1JWWl5iZmhqa2xsbGxra2ppaGhoaGlqa25wc3Z5fYCFiY6SlZeZmpqZlpKMhHtxZ11UTEQ+ODItJyIdGRUSDw4NDAwNDxEVGBwhJiovMzc6LTAxMzU3OTs+QURIS09UWFtfYWNkZWVlZWRkZGRkZGVmaGptcHN2eX2BhYqOkZOUlZSSjomCenJpYFdPSEE6NC8pJB8bFhMQDQwLCgoLDA0PEhUYHB8iJSgrIyUmKCosLjAzNjk8QERITE9SVVhaW1xdXV1eXl9fYGFiZGZoa21wc3Z6f4SIiouMjIqHg313b2hgWFFKQzw2MCsmIRwYFREPDAsKCQkJCQoMDhASFBcZHB4gGx0eICIkJigqLTAzNzo+QURISk1PUVJTVFVWV1hZWlxdX2FjZWhqbW9zd3t+gICAfnx5dW9qY11WUEpDPTcxLCciHhoWExAODAoJCAgICAgJCgwNDxETFRcZFRcZGhwdHyEkJiksLzI1ODw+QUNGR0lLTE1PUFFSVFVXWFpcXmFjZWdqbG5wcXFvbmtoZGBbVlFMR0E8NjEsJyMfGxgVEhAODAoJCAcHBwcHCAkKDA0PEBIUEhMVFhgaHB4gIiQnKSwvMTQ3OTs9P0FDREVHSElLTE5PUVNUVlhZW1xeX2BgYGBfXVpYVVFOSkZBPTg0MCsnJCAdGhcUEhAODAsJCAgHBwcHBwgJCgsMDQ8QEBETFBYXGRsdHyEjJScqLC4wMjQ2ODk7PD4/QEJDREVHSEpLTE1PUFFRUlJRUVBPTUtJR0RBPjs3NDAtKiYjIB4bGBYUEhAODQwKCgkICAgICAgJCgoLDA0PEBESExUWGBkbHR4gIiQlJykrLC4wMTM0NTY4OTo7PD0+P0BBQkNERERFRUREQ0NCQD89Ozk2NDEvLConJSIgHhwaGBYUEhEQDg0MDAsKCgoKCgoKCwsMDQ4PEBESExUWFxgaGxweHyEiJCUmKCkqLC0uLzAxMjM0NTU2Nzg4OTk5OTo5OTk5ODc2NTQyMS8tLCooJiQiIR8dHBoZFxYVFBIREBAPDg4NDQ0NDQ0NDQ4ODg8QExQVFRYXGBkaGhwdHh8gISIjJCUmJygpKSorLCwtLS4uLy8vMDAwMDAvLy8uLi0sKyopKCcmJSQjIiEfHh0cGxoZGBcXFhUUFBMTEhIRERERERERERESEhITGBgYGRkaGhobGxwcHR4eHx8gICEhIiIjIyQkJCUlJSYmJiYmJiYmJiYmJiUlJSQkIyMjIiIhISAgHx4eHR0cHBsbGhoZGRkYGBgXFxcXFxcWFhYXFxcXFxcXHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0d',
}

type RadiusAt = (latitude: number, longitude: number) => number

function radiusOf({ range: [low, high], radii }: Shape): RadiusAt {
  const bytes = Uint8Array.from(atob(radii), (character) => character.charCodeAt(0))
  const at = (row: number, column: number) => bytes[row * COLUMNS + (column % COLUMNS)]
  return (latitude, longitude) => {
    const y = Math.min(ROWS - 1, Math.max(0, (90 - latitude * 180 / Math.PI) / STEP))
    const x = (((longitude * 180 / Math.PI + 180) % 360) + 360) % 360 / STEP
    const row = Math.min(ROWS - 2, Math.floor(y))
    const column = Math.floor(x)
    const [v, u] = [y - row, x - column]
    const value = (at(row, column) * (1 - u) + at(row, column + 1) * u) * (1 - v)
      + (at(row + 1, column) * (1 - u) + at(row + 1, column + 1) * u) * v
    return low + (high - low) * value / 255
  }
}

export const phobosRadius = () => radiusOf(PHOBOS)
export const deimosRadius = () => radiusOf(DEIMOS)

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
        // Longitudes crowd together near the poles, so look farther round there to cover the same ground.
        const aside = Math.min(Math.PI / 3, step / Math.cos(latitude))
        const east = Cartesian3.subtract(surface(latitude, longitude + aside), surface(latitude, longitude - aside), new Cartesian3())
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
