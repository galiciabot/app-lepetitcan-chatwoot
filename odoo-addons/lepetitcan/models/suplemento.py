# -*- coding: utf-8 -*-
from odoo import fields, models


class LpcSuplemento(models.Model):
    _name = 'lepetitcan.suplemento'
    _description = 'Suplemento / cargo extra Le Petit Can'

    name = fields.Char(string='Nombre', required=True)
    codigo = fields.Char(string='Código', required=True, index=True)
    descripcion = fields.Text(
        string='Descripción',
        help='Explicación para el cliente (se muestra en el widget público).',
    )
    categoria = fields.Selection(
        [
            ('operativo', 'Recargo operativo'),
            ('cuidado_especial', 'Cuidado especial'),
            ('estetico', 'Complemento estético'),
        ],
        string='Categoría',
        default='operativo',
    )
    modo_tiempo = fields.Selection(
        [
            ('ninguno', 'Sin tiempo extra'),
            ('fijo_por_tamano', 'Minutos fijos por talla'),
            ('por_tramo', 'Por tramos de trabajo'),
        ],
        string='Cómo suma tiempo',
        default='ninguno',
    )
    duracion_por_tamano = fields.Text(
        string='Duración por talla (min)',
        help='JSON: {"Toy":5,"Pequeño":10,"Mediano":10,"Grande":15,"Gigante":15}. Cuando modo_tiempo=fijo_por_tamano.',
    )
    tramo_min = fields.Integer(
        string='Minutos por tramo',
        default=0,
        help='Duración de un tramo de trabajo extra. Cuando modo_tiempo=por_tramo.',
    )
    tramos_por_defecto = fields.Integer(
        string='Tramos por defecto',
        default=1,
        help='Tramos asumidos al agendar. Cuando modo_tiempo=por_tramo.',
    )
    modo_precio = fields.Selection(
        [
            ('ninguno', 'Sin coste'),
            ('fijo', 'Fijo'),
            ('por_tamano', 'Por talla'),
            ('por_tramo', 'Por tramo'),
            ('por_tamano_tramo', 'Por talla y por tramo'),
        ],
        string='Cómo suma precio',
        default='fijo',
    )
    precio_fijo = fields.Float(string='Precio fijo', default=0.0)
    precio_por_tamano = fields.Text(
        string='Precio por talla (JSON)',
        help='JSON: {"Toy":5,"Pequeño":10,"Mediano":10,"Grande":15,"Gigante":15}. Cuando modo_precio=por_tamano.',
    )
    precio_por_tramo = fields.Float(
        string='Precio por tramo',
        default=0.0,
        help='Coste de cada tramo. Cuando modo_precio=por_tramo.',
    )
    precio_tramo_por_tamano = fields.Text(
        string='Precio por tramo, por talla (JSON)',
        help='JSON: {"Toy":10,"Pequeño":12,"Mediano":15,"Grande":20,"Gigante":25}. Coste de cada tramo por talla. Cuando modo_precio=por_tamano_tramo.',
    )
    archivado = fields.Boolean(string='Archivado', default=False)