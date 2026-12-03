// Captured from .qa/food-first-final-fix-baseline before count mapping changes.
// Keep complete consumed facts, notes, history and absent energyMethod unchanged.
export const legacyFoodCounts = {
  "version": 1,
  "records": [
    {
      "id": "old-piece",
      "input": {
        "name": "old piece",
        "date": "2026-10-25",
        "mealType": "lunch",
        "basis": {
          "kind": "consumed"
        },
        "nutrients": {
          "energy": {
            "label": "热量",
            "unit": "kcal",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "protein": {
            "label": "蛋白质",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fat": {
            "label": "脂肪",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "carbs": {
            "label": "碳水",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fiber": {
            "label": "膳食纤维",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          }
        },
        "items": [
          {
            "id": "parsed-1",
            "name": "水煮鸡蛋",
            "kind": "food",
            "rawText": "1个水煮鸡蛋",
            "quantity": {
              "amount": 1,
              "unit": "piece"
            },
            "reference": {
              "catalogId": "usda:173424",
              "preparationConfirmed": true,
              "portionConfirmed": true,
              "gramsPerUnit": 50
            },
            "label": null,
            "manual": {},
            "attribution": "food",
            "history": [
              {
                "note": "legacy review",
                "reference": {
                  "catalogId": "usda:173424",
                  "preparationConfirmed": true,
                  "portionConfirmed": true,
                  "gramsPerUnit": 50
                }
              }
            ]
          }
        ]
      },
      "consumed": {
        "energy": {
          "label": "热量",
          "unit": "kcal",
          "value": 77.5,
          "source": "estimate",
          "note": "USDA FoodData Central / SR Legacy SR Legacy 2018 (April); usda:173424; 全蛋，水煮至熟，可食部; 50g可食部",
          "history": [],
          "coverage": "complete",
          "energyMethod": "declared"
        },
        "protein": {
          "label": "蛋白质",
          "unit": "g",
          "value": 6.29,
          "source": "estimate",
          "note": "USDA FoodData Central / SR Legacy SR Legacy 2018 (April); usda:173424; 全蛋，水煮至熟，可食部; 50g可食部",
          "history": [],
          "coverage": "complete"
        },
        "fat": {
          "label": "脂肪",
          "unit": "g",
          "value": 5.305,
          "source": "estimate",
          "note": "USDA FoodData Central / SR Legacy SR Legacy 2018 (April); usda:173424; 全蛋，水煮至熟，可食部; 50g可食部",
          "history": [],
          "coverage": "complete"
        },
        "carbs": {
          "label": "碳水",
          "unit": "g",
          "value": 0.56,
          "source": "estimate",
          "note": "USDA FoodData Central / SR Legacy SR Legacy 2018 (April); usda:173424; 全蛋，水煮至熟，可食部; 50g可食部",
          "history": [],
          "coverage": "complete"
        },
        "fiber": {
          "label": "膳食纤维",
          "unit": "g",
          "value": 0,
          "source": "estimate",
          "note": "USDA FoodData Central / SR Legacy SR Legacy 2018 (April); usda:173424; 全蛋，水煮至熟，可食部; 50g可食部",
          "history": [],
          "coverage": "complete"
        }
      },
      "revision": 3,
      "createdAt": "2026-10-25T01:00:00.000Z",
      "updatedAt": "2026-10-25T01:00:00.000Z"
    },
    {
      "id": "old-serving",
      "input": {
        "name": "old serving",
        "date": "2026-10-25",
        "mealType": "lunch",
        "basis": {
          "kind": "consumed"
        },
        "nutrients": {
          "energy": {
            "label": "热量",
            "unit": "kcal",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "protein": {
            "label": "蛋白质",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fat": {
            "label": "脂肪",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "carbs": {
            "label": "碳水",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fiber": {
            "label": "膳食纤维",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          }
        },
        "items": [
          {
            "id": "parsed-1",
            "name": "水煮鸡蛋",
            "kind": "food",
            "rawText": "1个水煮鸡蛋",
            "quantity": {
              "amount": 1,
              "unit": "serving"
            },
            "reference": {
              "catalogId": "usda:173424",
              "preparationConfirmed": true,
              "portionConfirmed": true,
              "gramsPerUnit": 50
            },
            "label": null,
            "manual": {},
            "attribution": "food",
            "history": [
              {
                "note": "legacy review",
                "reference": {
                  "catalogId": "usda:173424",
                  "preparationConfirmed": true,
                  "portionConfirmed": true,
                  "gramsPerUnit": 50
                }
              }
            ]
          }
        ]
      },
      "consumed": {
        "energy": {
          "label": "热量",
          "unit": "kcal",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "protein": {
          "label": "蛋白质",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "fat": {
          "label": "脂肪",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "carbs": {
          "label": "碳水",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "fiber": {
          "label": "膳食纤维",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        }
      },
      "revision": 3,
      "createdAt": "2026-10-25T01:00:00.000Z",
      "updatedAt": "2026-10-25T01:00:00.000Z"
    },
    {
      "id": "old-package",
      "input": {
        "name": "old package",
        "date": "2026-10-25",
        "mealType": "lunch",
        "basis": {
          "kind": "consumed"
        },
        "nutrients": {
          "energy": {
            "label": "热量",
            "unit": "kcal",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "protein": {
            "label": "蛋白质",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fat": {
            "label": "脂肪",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "carbs": {
            "label": "碳水",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          },
          "fiber": {
            "label": "膳食纤维",
            "unit": "g",
            "value": null,
            "source": "unknown",
            "note": "",
            "history": []
          }
        },
        "items": [
          {
            "id": "parsed-1",
            "name": "水煮鸡蛋",
            "kind": "food",
            "rawText": "1个水煮鸡蛋",
            "quantity": {
              "amount": 1,
              "unit": "package"
            },
            "reference": {
              "catalogId": "usda:173424",
              "preparationConfirmed": true,
              "portionConfirmed": true,
              "gramsPerUnit": 50
            },
            "label": null,
            "manual": {},
            "attribution": "food",
            "history": [
              {
                "note": "legacy review",
                "reference": {
                  "catalogId": "usda:173424",
                  "preparationConfirmed": true,
                  "portionConfirmed": true,
                  "gramsPerUnit": 50
                }
              }
            ]
          }
        ]
      },
      "consumed": {
        "energy": {
          "label": "热量",
          "unit": "kcal",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "protein": {
          "label": "蛋白质",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "fat": {
          "label": "脂肪",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "carbs": {
          "label": "碳水",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        },
        "fiber": {
          "label": "膳食纤维",
          "unit": "g",
          "value": null,
          "source": "unknown",
          "note": "",
          "history": [],
          "coverage": "partial"
        }
      },
      "revision": 3,
      "createdAt": "2026-10-25T01:00:00.000Z",
      "updatedAt": "2026-10-25T01:00:00.000Z"
    }
  ],
  "settings": {
    "dailyEnergyTarget": null
  },
  "appliedRequests": {}
} as const;
