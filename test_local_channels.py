import unittest
from local_channels import classify_name, local_channels

class LocalChannelsTest(unittest.TestCase):
    def test_channel_rules(self):
        cases = {
            "  mercado libre   garzón ": "other",
            "MERCADOLIBRE 8 DE OCTUBRE": "other",
            "DISTRIBUCIÓN": "dist",
            "IMPORTADORES(TIENDA OFICIAL)": "official",
            " IMPORTADORES ( TIENDA OFICIAL ) ": "official",
            "FUNCIONARIOS": "other",
            "Mercado Libre Paso de la Arena": "ml",
            "INSTAGRAM": "other",
            "FACEBOOK": "other",
            "Vendedor A": "counter",
            "MOSTRADOR": "counter",
            "MercadoLibre": "other",
            "Sin Vendedor": "other",
            "": "other",
        }
        for name, expected in cases.items():
            with self.subTest(name=name):
                self.assertEqual(classify_name(name), expected)

    def test_net_values_and_reconciliation(self):
        rows = [{"name": n, "sales": v} for n,v in [
            ("Vendedor A", 10000), ("Vendedor B", -1000),
            ("Mercado Libre Paso de la Arena", 2000),
            ("Distribución", 3000), ("Importadores(Tienda Oficial)", 4000),
            ("Facebook", 500), ("Mercado Libre Garzón", 1000),
            ("Funcionarios", 0), ("Instagram", 700),
            ("Mercado Libre 8 de Octubre", 900)]]
        record = {"sellers": rows, "sales": 21100}
        self.assertEqual(local_channels(record), {
            "channels": {"counter": 9000, "ml": 2000, "dist": 3000,
                         "official": 4000, "other": 3100}, "total": 18000})
        self.assertIsNone(local_channels(dict(record, sales=21101)))
        self.assertEqual(record["sales"], 21100)

    def test_missing_and_zero(self):
        self.assertIsNone(local_channels({"sales": 0}))
        self.assertIsNone(local_channels({"sales": 0, "sellers": []}))
        self.assertIsNone(local_channels({"sales": 0, "sellers": [{"name": "A", "sales": "0"}]}))
        self.assertEqual(local_channels({"sales": 0, "sellers": [{"name": "A", "sales": 0}]})["total"], 0)

if __name__ == "__main__":
    unittest.main()
