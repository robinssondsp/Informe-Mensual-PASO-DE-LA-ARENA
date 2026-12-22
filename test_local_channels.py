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
                         "official": 4000, "other": 3100}, "total": 21100, "selectedTotal": 18000})
        self.assertIsNone(local_channels(dict(record, sales=21101)))
        self.assertEqual(record["sales"], 21100)

    def test_all_imported_amounts_even_without_selected_channels(self):
        rows = [
            {"name": "Mercado Libre Garzón", "sales": 8400},
            {"name": "Instagram", "sales": 200},
            {"name": "Funcionarios", "sales": -350},
            {"name": "Sin Vendedor", "sales": 150},
        ]
        result = local_channels({"sellers": rows, "sales": 8400})
        self.assertEqual(result["total"], 8400)
        self.assertEqual(result["selectedTotal"], 0)
        self.assertEqual(result["channels"]["other"], 8400)

    def test_sample_full_report(self):
        rows = [{"name": name, "sales": amount} for name, amount in [
            ("Vendedor A", 43407271), ("Vendedor B", 41515777),
            ("Mercado Libre Paso de la Arena", 72236000),
            ("Distribución", 37584161), ("Importadores Tienda Oficial", 1168624),
            ("Funcionarios", 354400),
        ]]
        record = {"sellers": rows, "sales": 196266233}
        result = local_channels(record)
        self.assertEqual(result["total"], 196266233)
        self.assertEqual(result["selectedTotal"], 195911833)
        self.assertEqual(result["total"] - result["selectedTotal"], 354400)

    def test_missing_and_zero(self):
        self.assertIsNone(local_channels({"sales": 0}))
        self.assertIsNone(local_channels({"sales": 0, "sellers": []}))
        self.assertIsNone(local_channels({"sales": 0, "sellers": [{"name": "A", "sales": "0"}]}))
        self.assertEqual(local_channels({"sales": 0, "sellers": [{"name": "A", "sales": 0}]})["total"], 0)

if __name__ == "__main__":
    unittest.main()
