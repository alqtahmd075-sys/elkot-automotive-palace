const fs = require('fs');
const path = require('path');
const { db, initDB } = require('./server/config/database');

async function seedDatabase() {
  try {
    await initDB();
    console.log('Database tables created');

    // PORSCHE cars
    const porscheCars = [
      {
        brand: 'Porsche',
        name: '911 Carrera',
        model: '992',
        year: 2025,
        price: 125000,
        mainImage: '/images/cars/porsche-911-carrera.jpg',
        gallery: ['/images/cars/porsche-911-carrera.jpg', '/images/cars/porsche-911-interior.jpg', '/images/cars/porsche-911-engine.jpg', '/images/cars/porsche-911-side.jpg'],
        specs: {
          description: 'The Porsche 911 Carrera is a sports car that embodies the essence of Porsche. With its iconic design, advanced technology, and exceptional performance, it delivers an unmatched driving experience.',
          fuelType: 'Petrol',
          transmission: 'PDK - 7-speed automatic',
          engine: '3.0L Turbo Flat-6',
          engineHP: 385,
          seats: 2,
          batteryCapacity: '12V standard',
          colorExterior: 'Black',
          colorInterior: 'Black',
          condition: 'new',
          mileage: null,
          features: [
            'PASM suspension', 'Sports Chrono Package', 'Premium sound system',
            'Front seat heating', 'Park Assist', 'Head-up display', 'Navigation system',
            'Apple CarPlay / Android Auto', 'LED headlights', 'Panoramic roof',
            'Bose premium audio', 'Leather interior'
          ]
        },
        description: 'The new Porsche 911 Carrera combines classic design with modern technology. Featuring the latest iteration of the iconic flat-six engine, advanced driving dynamics, and premium interior, it is a true luxury sports car.',
        fuelType: 'Petrol',
        transmission: '7-speed PDK automatic',
        engine: '3.0L Turbo Flat-6',
        engineHP: 385,
        seats: 2,
        batteryCapacity: '12V standard',
        colorExterior: 'Black',
        colorInterior: 'Black',
        condition: 'new',
        mileage: null,
        features: ['PASM suspension', 'Sports Chrono Package', 'Premium sound system', 'Front seat heating', 'Park Assist', 'Head-up display', 'Navigation system', 'Apple CarPlay / Android Auto', 'LED headlights', 'Panoramic roof', 'Luxury leather interior', 'Bose audio system'],
        isFeatured: 1,
        status: 'available'
      },
      {
        brand: 'Porsche',
        name: 'Cayman',
        model: 'GT4',
        year: 2025,
        price: 115000,
        oldPrice: 125000,
        discountPercentage: 8.0,
        mainImage: '/images/cars/porsche-cayman-gt4.jpg',
        gallery: ['/images/cars/porsche-cayman-gt4.jpg', '/images/cars/porsche-cayman-interior.jpg', '/images/cars/porsche-cayman-engine.jpg', '/images/cars/porsche-cayman-side.jpg'],
        specs: {
          description: 'The Porsche Cayman GT4 offers exceptional performance and driving dynamics. With its powerful engine and lightweight chassis, it delivers an exhilarating driving experience.',
          fuelType: 'Petrol',
          transmission: '6-speed manual',
          engine: '3.8L Flat-6',
          engineHP: 385,
          seats: 2,
          batteryCapacity: '12V standard',
          colorExterior: 'Silver',
          colorInterior: 'Black',
          condition: 'used',
          mileage: 5000,
          features: ['Sports exhaust', 'Recaro seats', 'Carbon fiber interior', 'Roof rails', 'Trail mode', 'GPS-based traction control', 'Sport timing', 'Rear-wheel steering']
        },
        description: 'The Porsche Cayman GT4 is a pure driving machine. It offers the perfect balance of performance, handling, and style, making it a favorite among driving enthusiasts.',
        fuelType: 'Petrol',
        transmission: '6-speed manual',
        engine: '3.8L Flat-6',
        engineHP: 385,
        seats: 2,
        batteryCapacity: '12V standard',
        colorExterior: 'Silver',
        colorInterior: 'Black',
        condition: 'used',
        mileage: 5000,
        features: ['Sports exhaust', 'Recaro seats', 'Carbon fiber interior', 'Roof rails', 'Trail mode', 'GPS traction control', 'Sport timing', 'Rear-wheel steering'],
        isFeatured: 1,
        status: 'available'
      }
    ];

    // Insert Porsche cars
    for (const car of porscheCars) {
      db.get('SELECT * FROM cars WHERE brand = ? AND model = ? AND year = ?', [car.brand, car.model, car.year], (err, row) => {
        if (err) throw err;
        if (!row) {
          db.run('INSERT INTO cars (brand, name, model, year, price, oldPrice, discountPercentage, mainImage, gallery, specs, description, fuelType, transmission, engine, engineHP, seats, batteryCapacity, colorExterior, colorInterior, condition, mileage, features, isFeatured, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [car.brand, car.name, car.model, car.year, car.price, car.oldPrice, car.discountPercentage, car.mainImage, JSON.stringify(car.gallery), JSON.stringify(car.specs), car.description, car.fuelType, car.transmission, car.engine, car.engineHP, car.seats, car.batteryCapacity, car.colorExterior, car.colorInterior, car.condition, car.mileage, JSON.stringify(car.features), car.isFeatured, car.status],
            function(err) {
              if (err) throw err;
              console.log(`Inserted: ${car.brand} ${car.name} (${car.model}) - $${car.price}`);
            }
          );
        }
      });
    }

    // Check if all seed cars are inserted
    db.get('SELECT COUNT(*) as total FROM cars', (err, result) => {
      if (err) throw err;
      console.log(`Total cars in database: ${result.total}`);

      if (result.total > 0) {
        console.log('Database seeded successfully!');
      }

      db.close();
    });
  } catch (error) {
    console.error('Failed to seed database:', error);
    db.close();
    process.exit(1);
  }
}

seedDatabase();
