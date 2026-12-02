"""Lo que dice el detector de Python sobre el corpus, para compararlo con el de JavaScript."""
import json, sys
sys.path.insert(0, sys.argv[1])
from anonimizador.nucleo.deteccion import analizar_linea, nombres_de_empresa
from anonimizador.escaneados import comprobar
lineas = open(sys.argv[2], encoding="utf-8").read().splitlines()
AJUSTES = {
    "nada": ([], [], []),
    "medicos_y_centros": ([], [], ["Personal sanitario", "Centro"]),
    "con_palabras": (["Marta", "Sánchez", "Iturbe", "Ana Torres", "Transportes Pérez"], ["Palé", "ana torres"], ["Personal sanitario"]),
    "sin_telefono_ni_empresa": ([], [], ["sin:Teléfono", "sin:Empresa", "sin:Nombre"]),
}
salida = {"analizar": {}, "empresas": nombres_de_empresa("\n".join(lineas)), "comprobar": {}}
for nombre, (terminos, nunca, ajustes) in AJUSTES.items():
    salida["analizar"][nombre] = [[[h.texto, h.tipo, h.certeza, h.inicio, h.fin]
                                   for h in analizar_linea(l, terminos, nunca, set(ajustes))] for l in lineas]
    salida["comprobar"][nombre] = comprobar("\n".join(lineas), ["MARTA SÁNCHEZ", "Ana"], {"DNI", "Teléfono"},
                                            terminos_propios=terminos, nunca_tocar=nunca, tambien_tachar=set(ajustes))
salida["ajustes"] = {k: v for k, v in AJUSTES.items()}
json.dump(salida, open(sys.argv[3], "w", encoding="utf-8"), ensure_ascii=False, indent=1)
